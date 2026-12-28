// Base de datos del servidor (SQLite). Las migraciones usan `PRAGMA user_version`, como en la app.
import Database from 'better-sqlite3';

export type Db = Database.Database;

const MIGRATIONS = [
  `
  CREATE TABLE user (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  ) STRICT;

  -- De las sesiones y las invitaciones solo se guarda el hash: con la base de datos no se puede entrar
  CREATE TABLE session (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('app', 'admin')),
    last_used_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX session_user ON session (user_id);

  CREATE TABLE invitation (
    code_hash TEXT PRIMARY KEY,
    note TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL
  ) STRICT;

  -- Lugares marcados y viajes. \`data\` nulo es un borrado, que hay que contar a los demás móviles.
  -- \`updated_at\` es cuándo se cambió en el móvil, en milisegundos
  CREATE TABLE sync_item (
    user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('place', 'trip')),
    id TEXT NOT NULL,
    data TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, kind, id)
  ) STRICT, WITHOUT ROWID;
  `,
  // De las sesiones que ya había no se sabe cuándo se abrieron: cuentan desde su último uso
  `
  ALTER TABLE session ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
  UPDATE session SET created_at = last_used_at;
  `,
];

export function openDatabase(file: string): Db {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  const migrate = db.transaction(() => {
    const version = db.pragma('user_version', { simple: true }) as number;
    if (version > MIGRATIONS.length) {
      throw new Error('La base de datos es de una versión más nueva del servidor. Actualízalo.');
    }
    for (const sql of MIGRATIONS.slice(version)) db.exec(sql);
    db.pragma(`user_version = ${MIGRATIONS.length}`);
  });
  migrate.immediate();
  return db;
}
