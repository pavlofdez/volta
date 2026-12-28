// Lo que usa la app móvil. Es lo único que se publica en internet.
import { setTimeout as delay } from 'node:timers/promises';

import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';

import { AccountError, type Accounts, type User, type VerifiedUser } from './accounts.ts';
import type { Items } from './items.ts';
import { createLoginLimiter, type LoginLimiter } from './limiter.ts';
import { createKnownOrigins, networkOf } from './origin.ts';
import { createLoginQueue, type LoginQueue } from './queue.ts';

/** Sube cuando un cambio deja de ser compatible con las apps ya instaladas. */
export const API_VERSION = 1;

export interface Services {
  accounts: Accounts;
  items: Items;
  /** Dirección de quien hace la petición. */
  clientIp: (c: Context) => string;
  /** Para los tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
}

type Env = { Variables: { user: User; token: string } };

/** Lee el cuerpo y comprueba que los campos pedidos son textos. */
async function textFields<K extends string>(c: Context, ...names: K[]): Promise<Record<K, string>> {
  const body: unknown = await c.req.json().catch(() => null);
  const fields = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  for (const name of names) {
    if (typeof fields[name] !== 'string') throw new AccountError(400, 'invalid_request');
  }
  return fields as Record<K, string>;
}

/** Cada puerta de entrada tiene la suya, para que saturar una no cierre las demás. */
export interface Door {
  limiter: LoginLimiter;
  queue: LoginQueue;
}
export const createDoor = (now?: () => number): Door => ({
  limiter: createLoginLimiter(now),
  queue: createLoginQueue(),
});

/**
 * Comprueba la contraseña respetando el límite de intentos. Devuelve `null` si está bloqueado.
 * `origin` es desde dónde se intenta; si es `known`, no espera detrás de los desconocidos.
 */
export async function checkLogin(
  { accounts, sleep = delay }: Pick<Services, 'accounts' | 'sleep'>,
  { limiter, queue }: Door,
  origin: string,
  username: string,
  password: string,
  known = false,
): Promise<VerifiedUser | null> {
  if (limiter.isBlocked(origin, username)) return null;
  const wait = limiter.waitMs(origin, username);
  limiter.addAttempt(origin, username);
  if (wait > 0) await sleep(wait);
  const from = { network: networkOf(origin), known };
  const user = await queue(() => accounts.login(username, password), from);
  if (!user) {
    limiter.forgiveUser(origin, username);
    throw new AccountError(503, 'busy');
  }
  limiter.removeAttempt(origin, username);
  return user;
}

export function createApi(services: Services) {
  const { accounts, items, clientIp, now } = services;
  const app = new Hono<Env>();
  const loginDoor = createDoor(now);
  const sessionDoor = createDoor(now);
  const knownOrigins = createKnownOrigins(now);

  app.onError((error, c) => {
    if (error instanceof AccountError) return c.json({ error: error.code }, error.status);
    console.error(error);
    return c.json({ error: 'internal' }, 500);
  });
  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  const small = bodyLimit({
    maxSize: 10_000,
    onError: (c) => c.json({ error: 'too_large' }, 413),
  });
  const large = bodyLimit({
    maxSize: 10_000_000,
    onError: (c) => c.json({ error: 'too_large' }, 413),
  });

  /** Va antes que `small` y `large`, que pueden leer el envío entero para medirlo. */
  const signedIn = createMiddleware<Env>(async (c, next) => {
    const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    const user = token && accounts.userOfSession(token, 'app');
    if (!token || !user) return c.json({ error: 'signed_out' }, 401);
    c.set('user', user);
    c.set('token', token);
    knownOrigins.add(clientIp(c));
    await next();
  });

  /** Vuelve a pedir la contraseña. Cuenta por sesión: los fallos de otros no afectan a esta. */
  const confirmPassword = (c: Context<Env>, password: string) =>
    checkLogin(services, sessionDoor, c.get('token'), c.get('user').username, password);
  const tooMany = (c: Context) => c.json({ error: 'too_many_attempts' }, 429);

  const session = (user: VerifiedUser) => ({
    token: accounts.createSession(user, 'app'),
    id: user.id,
    username: user.username,
  });

  app.get('/api/info', (c) => c.json({ app: 'volta', api: API_VERSION }));

  app.post('/api/register', small, async (c) => {
    const { code, username, password } = await textFields(c, 'code', 'username', 'password');
    return c.json(session(await accounts.register(code, username, password)), 201);
  });

  app.post('/api/login', small, async (c) => {
    const { username, password } = await textFields(c, 'username', 'password');
    const ip = clientIp(c);
    const known = knownOrigins.has(ip);
    const user = await checkLogin(services, loginDoor, ip, username, password, known);
    if (!user) return tooMany(c);
    knownOrigins.add(ip);
    return c.json(session(user));
  });

  app.post('/api/logout', signedIn, (c) => {
    accounts.deleteSession(c.get('token'));
    return c.body(null, 204);
  });

  /** Cierra las sesiones de todos los móviles y devuelve una nueva para este. */
  app.post('/api/password', signedIn, small, async (c) => {
    const { current, next } = await textFields(c, 'current', 'next');
    const user = await confirmPassword(c, current);
    if (!user) return tooMany(c);
    return c.json(session(await accounts.changePassword(user, next)));
  });

  app.post('/api/delete-account', signedIn, small, async (c) => {
    const { password } = await textFields(c, 'password');
    const user = await confirmPassword(c, password);
    if (!user) return tooMany(c);
    accounts.deleteOwnUser(user);
    return c.body(null, 204);
  });

  app.get('/api/items', signedIn, (c) => c.json({ items: items.list(c.get('user').id) }));

  app.post('/api/items', signedIn, large, async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    items.save(c.get('user').id, (body as { items?: unknown } | null)?.items);
    return c.body(null, 204);
  });

  return app;
}
