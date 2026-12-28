// Usuarios, invitaciones y sesiones.
import { randomUUID } from 'node:crypto';

import type { Db } from './db.ts';
import { hashPassword, hashToken, randomToken, verifyPassword } from './passwords.ts';
import { isWeakPassword } from './weakPasswords.ts';

const DAY = 24 * 60 * 60 * 1000;
const INVITATION_DAYS = 7;
/** Una sesión caduca si no se usa en `unused` días, y siempre a los `total` de abrirla. */
const SESSION_DAYS = { app: { unused: 90, total: 365 }, admin: { unused: 1, total: 7 } };
type SessionKind = keyof typeof SESSION_DAYS;

export interface User {
  id: string;
  username: string;
  isAdmin: boolean;
}

/**
 * Alguien que acaba de demostrar que sabe su contraseña. Comprobarla lleva un rato y mientras tanto
 * puede cambiar, así que lo que se haga después exige que `passwordHash` siga siendo el actual.
 */
export interface VerifiedUser extends User {
  passwordHash: string;
}

/** Error previsto. `code` es lo que recibe la app. */
export class AccountError extends Error {
  readonly code: string;
  readonly status: 400 | 401 | 403 | 409 | 503;
  constructor(status: 400 | 401 | 403 | 409 | 503, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

interface UserRow {
  id: string;
  username: string;
  password: string;
  is_admin: number;
}

const toUser = (row: UserRow): User => ({
  id: row.id,
  username: row.username,
  isAdmin: row.is_admin === 1,
});

const toVerified = (row: UserRow): VerifiedUser => ({ ...toUser(row), passwordHash: row.password });

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,29}$/;

function checkPassword(password: string, username: string) {
  if (password.length < 10 || password.length > 200) {
    throw new AccountError(400, 'invalid_password');
  }
  if (isWeakPassword(password, username)) throw new AccountError(400, 'weak_password');
}

export function createAccounts(db: Db, now: () => number = Date.now) {
  const findByName = db.prepare<[string], UserRow>('SELECT * FROM user WHERE username = ?');
  const findById = db.prepare<[string], UserRow>('SELECT * FROM user WHERE id = ?');
  const findInvitation = db.prepare<[string, number], { is_admin: number }>(
    'SELECT is_admin FROM invitation WHERE code_hash = ? AND expires_at > ?',
  );
  const countAdmins = () =>
    db.prepare('SELECT count(*) FROM user WHERE is_admin = 1').pluck().get() as number;

  function createInvitation({ note = '', isAdmin = false } = {}): string {
    const code = randomToken(16);
    db.prepare('DELETE FROM invitation WHERE expires_at <= ?').run(now());
    db.prepare(
      'INSERT INTO invitation (code_hash, note, is_admin, expires_at) VALUES (?, ?, ?, ?)',
    ).run(hashToken(code), note.slice(0, 100), isAdmin ? 1 : 0, now() + INVITATION_DAYS * DAY);
    return code;
  }

  async function register(code: string, name: string, password: string): Promise<VerifiedUser> {
    const codeHash = hashToken(code.trim());
    if (!findInvitation.get(codeHash, now())) throw new AccountError(403, 'invalid_invitation');
    const username = name.trim().toLowerCase();
    if (!USERNAME.test(username)) throw new AccountError(400, 'invalid_username');
    checkPassword(password, username);
    const hash = await hashPassword(password);
    return db
      .transaction(() => {
        // Se vuelve a mirar: mientras se calculaba el hash la ha podido usar otra persona
        const invitation = findInvitation.get(codeHash, now());
        if (!invitation) throw new AccountError(403, 'invalid_invitation');
        if (findByName.get(username)) throw new AccountError(409, 'username_taken');
        const id = randomUUID();
        db.prepare(
          'INSERT INTO user (id, username, password, is_admin, created_at) VALUES (?, ?, ?, ?, ?)',
        ).run(id, username, hash, invitation.is_admin, now());
        db.prepare('DELETE FROM invitation WHERE code_hash = ?').run(codeHash);
        return toVerified(findById.get(id)!);
      })
      .immediate();
  }

  async function login(name: string, password: string): Promise<VerifiedUser> {
    const row = findByName.get(name.trim());
    if (!(await verifyPassword(password.slice(0, 200), row?.password)) || !row) {
      throw new AccountError(401, 'wrong_credentials');
    }
    return toVerified(row);
  }

  /** Hay que llamarla dentro de la transacción que hace el cambio. */
  function checkStillVerified({ id, passwordHash }: VerifiedUser) {
    if (findById.get(id)?.password !== passwordHash) {
      throw new AccountError(401, 'wrong_credentials');
    }
  }

  function createSession(user: VerifiedUser, kind: SessionKind): string {
    const token = randomToken();
    for (const [k, { unused, total }] of Object.entries(SESSION_DAYS)) {
      db.prepare(
        'DELETE FROM session WHERE kind = ? AND (last_used_at <= ? OR created_at <= ?)',
      ).run(k, now() - unused * DAY, now() - total * DAY);
    }
    db.transaction(() => {
      checkStillVerified(user);
      db.prepare(
        `INSERT INTO session (token_hash, user_id, kind, last_used_at, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(hashToken(token), user.id, kind, now(), now());
    }).immediate();
    return token;
  }

  const findSession = db.prepare<
    [string, string, number, number],
    UserRow & { last_used_at: number }
  >(
    `SELECT user.*, session.last_used_at FROM session JOIN user ON user.id = session.user_id
     WHERE token_hash = ? AND kind = ? AND last_used_at > ? AND session.created_at > ?`,
  );

  function userOfSession(token: string, kind: SessionKind): User | null {
    const { unused, total } = SESSION_DAYS[kind];
    const row = findSession.get(hashToken(token), kind, now() - unused * DAY, now() - total * DAY);
    if (!row) return null;
    // Con una vez por hora basta para saber si se sigue usando
    if (now() - row.last_used_at > DAY / 24) {
      db.prepare('UPDATE session SET last_used_at = ? WHERE token_hash = ?').run(
        now(),
        hashToken(token),
      );
    }
    return toUser(row);
  }

  const deleteSession = (token: string) =>
    void db.prepare('DELETE FROM session WHERE token_hash = ?').run(hashToken(token));

  /** Hay que llamarla dentro de una transacción. */
  function savePassword(userId: string, hash: string) {
    db.prepare('UPDATE user SET password = ? WHERE id = ?').run(hash, userId);
    db.prepare('DELETE FROM session WHERE user_id = ?').run(userId);
  }

  /** Cambia la contraseña y cierra todas las sesiones. */
  async function changePassword(user: VerifiedUser, password: string): Promise<VerifiedUser> {
    checkPassword(password, user.username);
    const hash = await hashPassword(password);
    db.transaction(() => {
      checkStillVerified(user);
      savePassword(user.id, hash);
    }).immediate();
    return { ...user, passwordHash: hash };
  }

  /**
   * Pone una contraseña al azar y la devuelve, para quien haya olvidado la suya. Cierra todas las
   * sesiones. Vale siempre, aunque la contraseña esté cambiando a la vez.
   */
  async function resetPassword(userId: string): Promise<string> {
    const password = randomToken(9);
    const hash = await hashPassword(password);
    db.transaction(() => savePassword(userId, hash)).immediate();
    return password;
  }

  /** Borra al usuario con todos sus datos. Siempre tiene que quedar algún administrador. */
  function deleteUser(userId: string): void {
    db.transaction(() => {
      if (findById.get(userId)?.is_admin === 1 && countAdmins() === 1) {
        throw new AccountError(409, 'last_admin');
      }
      db.prepare('DELETE FROM user WHERE id = ?').run(userId);
    }).immediate();
  }

  /** Lo mismo, cuando lo pide la propia persona. */
  const deleteOwnUser = (user: VerifiedUser): void =>
    db
      .transaction(() => {
        checkStillVerified(user);
        deleteUser(user.id);
      })
      .immediate();

  return {
    createInvitation,
    register,
    login,
    createSession,
    userOfSession,
    deleteSession,
    changePassword,
    resetPassword,
    deleteUser,
    deleteOwnUser,
    hasAdmin: () => countAdmins() > 0,
    findUser: (username: string) => {
      const row = findByName.get(username);
      return row ? toUser(row) : null;
    },
    listUsers: () =>
      db
        .prepare<
          [],
          { id: string; username: string; is_admin: number; last_used_at: number | null }
        >(
          `SELECT id, username, is_admin,
             (SELECT max(last_used_at) FROM session WHERE user_id = user.id) AS last_used_at
           FROM user ORDER BY username`,
        )
        .all(),
    listInvitations: () =>
      db
        .prepare<
          [number],
          { code_hash: string; note: string; is_admin: number; expires_at: number }
        >('SELECT * FROM invitation WHERE expires_at > ? ORDER BY expires_at')
        .all(now()),
    deleteInvitation: (codeHash: string) =>
      void db.prepare('DELETE FROM invitation WHERE code_hash = ?').run(codeHash),
  };
}

export type Accounts = ReturnType<typeof createAccounts>;
