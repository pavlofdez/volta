import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import type { Context } from 'hono';

import { createAccounts } from '../src/accounts.ts';
import { createAdmin } from '../src/admin.ts';
import { createApi } from '../src/api.ts';
import { openDatabase } from '../src/db.ts';
import { createItems } from '../src/items.ts';
import { createLoginLimiter } from '../src/limiter.ts';
import { hashToken } from '../src/passwords.ts';
import { createLoginQueue } from '../src/queue.ts';
import { isWeakPassword } from '../src/weakPasswords.ts';

const PASSWORD = 'una contraseña larga';
const DAY = 24 * 60 * 60 * 1000;

function setup() {
  const clock = { now: Date.now() };
  const now = () => clock.now;
  /** Desde dónde llegan las peticiones. */
  const client = { ip: '10.0.0.1' };
  const waits: number[] = [];
  const db = openDatabase(':memory:');
  const accounts = createAccounts(db, now);
  const services = {
    accounts,
    items: createItems(db),
    clientIp: (c: Context) => c.req.header('X-Test-Ip')!,
    now,
    sleep: async (ms: number) => void waits.push(ms),
  };
  const api = createApi(services);
  const admin = createAdmin(services);

  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await api.request(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Test-Ip': client.ip,
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const join = async (username: string, isAdmin = false) => {
    const code = accounts.createInvitation({ isAdmin });
    const { body } = await call('POST', '/api/register', { code, username, password: PASSWORD });
    return body.token as string;
  };
  /** Formulario de la administración, enviado desde su propia página. */
  const form = (
    path: string,
    fields: Record<string, string>,
    cookie = '',
    origin = 'http://admin',
  ) =>
    admin.request(`http://admin${path}`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'X-Test-Ip': client.ip,
        Cookie: cookie,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(fields).toString(),
    });
  const adminCookie = async (username: string) => {
    const res = await form('/login', { username, password: PASSWORD });
    return res.headers.get('Set-Cookie')!.split(';')[0];
  };
  return { clock, client, waits, db, accounts, api, call, join, admin, form, adminCookie };
}

/** De 20 en 20, que caben en la cola de contraseñas. */
async function inBatches<T>(count: number, task: (i: number) => Promise<T>): Promise<T[]> {
  const results: T[] = [];
  while (results.length < count) {
    const start = results.length;
    const length = Math.min(20, count - start);
    results.push(...(await Promise.all(Array.from({ length }, (_, i) => task(start + i)))));
  }
  return results;
}

const place = (id: string, status: string | null, updated_at: number) => ({
  kind: 'place',
  id,
  data: status && { status },
  updated_at,
});

test('una invitación sirve para una sola cuenta', async () => {
  const { accounts, call } = setup();
  const code = accounts.createInvitation();
  const first = await call('POST', '/api/register', { code, username: 'Ana', password: PASSWORD });
  assert.equal(first.status, 201);
  assert.equal(first.body.username, 'ana');
  assert.equal(first.body.id, accounts.findUser('ana')!.id);
  const second = await call('POST', '/api/register', { code, username: 'eva', password: PASSWORD });
  assert.deepEqual([second.status, second.body.error], [403, 'invalid_invitation']);
});

test('dos registros a la vez con la misma invitación crean una cuenta', async () => {
  const { accounts, call } = setup();
  const code = accounts.createInvitation();
  const results = await Promise.all(
    ['ana', 'eva'].map((username) =>
      call('POST', '/api/register', { code, username, password: PASSWORD }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 403]);
});

test('un registro rechazado no gasta la invitación', async () => {
  const { accounts, call, join } = setup();
  await join('ana');
  const code = accounts.createInvitation();
  const attempt = (username: string, password = PASSWORD) =>
    call('POST', '/api/register', { code, username, password });
  assert.equal((await attempt('ANA')).body.error, 'username_taken');
  assert.equal((await attempt('a b')).body.error, 'invalid_username');
  assert.equal((await attempt('eva', 'corta')).body.error, 'invalid_password');
  assert.equal((await attempt('eva')).status, 201);
});

test('no se aceptan contraseñas fáciles de adivinar', async () => {
  for (const password of [
    '1234567890',
    'Password2026!',
    'contraseña1234',
    'password123456789',
    'aaaaaaaaaaaa',
    'abcabcabcabc',
    'fghijklmnopq',
    'soy marcopolo y ya',
    'MARCOPOLO99',
  ]) {
    assert.equal(isWeakPassword(password, 'marcopolo'), true, password);
  }
  assert.equal(isWeakPassword('ana1234567', 'ana'), true);
  for (const password of [PASSWORD, 'mañana voy a Lisboa', 'dragon-5592-8317-4460', 'kT9$wq2LxZ']) {
    assert.equal(isWeakPassword(password, 'ana'), false, password);
  }

  const { accounts, call, join } = setup();
  const token = await join('ana');
  const change = { current: PASSWORD, next: '1234567890' };
  assert.equal((await call('POST', '/api/password', change, token)).body.error, 'weak_password');
  const code = accounts.createInvitation();
  const eva = { code, username: 'eva', password: 'Password2026!' };
  assert.equal((await call('POST', '/api/register', eva)).body.error, 'weak_password');
});

test('las invitaciones caducan', async () => {
  const { accounts, call, clock } = setup();
  const code = accounts.createInvitation();
  clock.now += 8 * DAY;
  const { status } = await call('POST', '/api/register', {
    code,
    username: 'ana',
    password: PASSWORD,
  });
  assert.equal(status, 403);
});

test('entrar, cerrar sesión y no poder seguir', async () => {
  const { call, join } = setup();
  await join('ana');
  const { body } = await call('POST', '/api/login', { username: 'Ana', password: PASSWORD });
  assert.equal((await call('GET', '/api/items', undefined, body.token)).status, 200);
  assert.equal((await call('POST', '/api/logout', undefined, body.token)).status, 204);
  assert.equal((await call('GET', '/api/items', undefined, body.token)).status, 401);
  assert.equal((await call('GET', '/api/items')).status, 401);
});

test('la sesión de la app caduca a los 90 días sin uso, y al año aunque se use', async () => {
  const { call, clock, join } = setup();
  const status = async (token: string) =>
    (await call('GET', '/api/items', undefined, token)).status;
  const unused = await join('ana');
  clock.now += 89 * DAY;
  assert.equal(await status(unused), 200);
  clock.now += 91 * DAY;
  assert.equal(await status(unused), 401);

  const used = await join('eva');
  for (let days = 60; days < 365; days += 60) {
    clock.now += 60 * DAY;
    assert.equal(await status(used), 200);
  }
  clock.now += 6 * DAY; // 366 en total
  assert.equal(await status(used), 401);
});

test('la sesión de la administración caduca a la semana aunque se use', async () => {
  const { admin, adminCookie, clock, join } = setup();
  await join('boss', true);
  const cookie = await adminCookie('boss');
  const isOpen = async () => {
    const res = await admin.request('/', { headers: { Cookie: cookie } });
    return (await res.text()).includes('Cerrar sesión de boss');
  };
  for (let i = 0; i < 13; i++) {
    clock.now += DAY / 2;
    assert.ok(await isOpen());
  }
  clock.now += 0.6 * DAY; // 7,1 días en total
  assert.ok(!(await isOpen()));
});

test('al actualizar el servidor se conservan las sesiones abiertas', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'volta-'));
  const file = path.join(folder, 'volta.db');
  let db = openDatabase(file);
  try {
    // Como estaba en la versión 1
    db.exec('ALTER TABLE session DROP COLUMN created_at');
    db.pragma('user_version = 1');
    db.exec("INSERT INTO user VALUES ('u1', 'ana', 'x', 0, 0)");
    db.prepare("INSERT INTO session VALUES (?, 'u1', 'app', ?)").run(
      hashToken('token'),
      Date.now() - 80 * DAY,
    );
    db.close();
    db = openDatabase(file);
    assert.equal(createAccounts(db).userOfSession('token', 'app')?.username, 'ana');
  } finally {
    db.close();
    fs.rmSync(folder, { recursive: true });
  }
});

test('la respuesta es la misma si falla el usuario o la contraseña', async () => {
  const { call, join } = setup();
  await join('ana');
  const wrong = await call('POST', '/api/login', { username: 'ana', password: 'no es esta' });
  const unknown = await call('POST', '/api/login', { username: 'nadie', password: 'no es esta' });
  assert.deepEqual(wrong, unknown);
  assert.equal(wrong.status, 401);
});

test('tras muchos fallos se bloquea un rato, aunque lleguen a la vez', async () => {
  const { call, join, clock } = setup();
  await join('ana');
  const login = (password: string) => call('POST', '/api/login', { username: 'ana', password });
  const results = await Promise.all(Array.from({ length: 15 }, () => login('no es esta')));
  assert.equal(results.filter((r) => r.status === 401).length, 10);
  assert.equal((await login(PASSWORD)).status, 429);
  clock.now += 16 * 60 * 1000;
  assert.equal((await login(PASSWORD)).status, 200);
});

test('los fallos de otros contra una cuenta la hacen esperar, pero no la bloquean', async () => {
  const { call, join, form, client, waits } = setup();
  await join('boss', true);
  const login = (password: string) => call('POST', '/api/login', { username: 'boss', password });
  assert.equal((await login(PASSWORD)).status, 200);
  assert.deepEqual(waits, []);

  const failures = await inBatches(100, (i) => {
    client.ip = `203.0.113.${i % 10}`;
    return login('no es esta');
  });
  assert.ok(failures.every((r) => r.status === 401));

  client.ip = '10.0.0.1';
  waits.length = 0;
  assert.equal((await login(PASSWORD)).status, 200);
  // La app deja de esperar a los 20 segundos
  assert.ok(waits.length === 1 && waits[0] > 0 && waits[0] <= 5000);
  assert.equal((await form('/login', { username: 'boss', password: PASSWORD })).status, 303);
});

test('los fallos al entrar en la app no afectan a la administración ni a las sesiones abiertas', async () => {
  const { call, join, form } = setup();
  const boss = await join('boss', true);
  await inBatches(50, (i) =>
    call('POST', '/api/login', { username: `nadie${i}`, password: 'no es esta' }),
  );
  const login = await call('POST', '/api/login', { username: 'boss', password: PASSWORD });
  assert.equal(login.status, 429);
  assert.equal((await form('/login', { username: 'boss', password: PASSWORD })).status, 303);
  const change = { current: PASSWORD, next: 'otra contraseña' };
  assert.equal((await call('POST', '/api/password', change, boss)).status, 200);
});

test('si llegan muchos intentos a la vez se rechazan los que no caben, sin saturar el resto', async () => {
  const { accounts, call, client, form, join } = setup();
  const boss = await join('boss', true);
  const { login } = accounts;
  let running = 0;
  let most = 0;
  accounts.login = async (...args) => {
    most = Math.max(most, ++running);
    return login(...args).finally(() => running--);
  };
  const flood = Array.from({ length: 100 }, (_, i) => {
    client.ip = `203.0.113.${i}`;
    return call('POST', '/api/login', { username: `nadie${i}`, password: 'no es esta' });
  });
  const results = await Promise.all(flood);
  assert.equal(most, 2);
  const busy = results.filter((r) => r.status === 503);
  assert.equal(busy.length, 78);
  assert.ok(busy.every((r) => r.body.error === 'busy'));
  assert.equal(results.filter((r) => r.status === 401).length, 22);

  // Con la cola llena se puede seguir entrando en la administración y usando la sesión abierta
  const again = Array.from({ length: 30 }, (_, i) => {
    client.ip = `198.51.100.${i}`;
    return call('POST', '/api/login', { username: `nadie${i}`, password: 'no es esta' });
  });
  client.ip = '10.0.0.1';
  assert.equal((await form('/login', { username: 'boss', password: PASSWORD })).status, 303);
  const change = { current: PASSWORD, next: 'otra contraseña' };
  assert.equal((await call('POST', '/api/password', change, boss)).status, 200);
  await Promise.all(again);
});

test('quien ya usa su cuenta desde un sitio puede entrar aunque otros llenen la cola', async () => {
  const { call, client, join } = setup();
  const token = await join('ana');
  // Basta con que un móvil sincronice desde esa conexión
  await call('GET', '/api/items', undefined, token);
  const login = (username: string, password: string) =>
    call('POST', '/api/login', { username, password });
  const flood = Array.from({ length: 200 }, (_, i) => {
    client.ip = `203.0.${i}.1`;
    return login(`nadie${i}`, 'no es esta');
  });
  client.ip = '10.0.0.1';
  assert.equal((await login('ana', PASSWORD)).status, 200);
  const results = await Promise.all(flood);
  assert.ok(results.some((r) => r.status === 503));
});

test('desde una sola red no se puede llenar la cola a quien llega de un sitio nuevo', async () => {
  const { call, client, join } = setup();
  await join('ana');
  const flood = (start: number) =>
    Array.from({ length: 60 }, (_, i) => {
      client.ip = `2001:db8:1:${(start + i).toString(16)}::1`;
      return call('POST', '/api/login', { username: `nadie${start + i}`, password: 'no es esta' });
    });
  const before = flood(0);
  client.ip = '198.51.100.7';
  const owner = call('POST', '/api/login', { username: 'ana', password: PASSWORD });
  const after = flood(60);
  assert.equal((await owner).status, 200);
  await Promise.all([...before, ...after]);
});

test('con la cola llena desde muchas redes, el sitio se reparte al azar', async () => {
  const queue = createLoginQueue();
  const from = (network: string) => ({ network, known: false });
  let served = 0;
  for (let round = 0; round < 100; round++) {
    const others = Array.from({ length: 40 }, (_, i) => queue(async () => true, from(`red${i}`)));
    if (await queue(async () => true, from('nueva'))) served += 1;
    await Promise.all(others);
  }
  assert.ok(served > 50, `${served} de 100`);
});

test('un rechazo por falta de sitio no cuenta contra la persona, pero sí contra el origen', () => {
  const limiter = createLoginLimiter();
  const reject = (username: string) => {
    limiter.addAttempt('203.0.113.1', username);
    limiter.forgiveUser('203.0.113.1', username);
  };
  for (let i = 0; i < 49; i++) reject('ana');
  assert.equal(limiter.isBlocked('203.0.113.1', 'ana'), false);
  assert.equal(limiter.waitMs('198.51.100.1', 'ana'), 0);
  reject('ana');
  assert.equal(limiter.isBlocked('203.0.113.1', 'eva'), true);
  assert.equal(limiter.isBlocked('198.51.100.1', 'ana'), false);
});

test('con la sesión abierta también se limita probar contraseñas, aunque cambie la IP', async () => {
  const { call, join, client } = setup();
  const ana = await join('ana');
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    client.ip = `203.0.113.${i}`;
    const { status } = await call('POST', '/api/delete-account', { password: 'no es esta' }, ana);
    statuses.push(status);
  }
  assert.deepEqual(statuses, [...Array(10).fill(401), 429]);
});

test('las direcciones IPv6 de una misma red /64 cuentan como una', () => {
  const limiter = createLoginLimiter();
  for (let i = 1; i <= 10; i++) limiter.addAttempt(`2001:db8:0:1::${i}`, 'ana');
  assert.ok(limiter.isBlocked('2001:db8:0:1:aaaa:bbbb:cccc:dddd', 'ana'));
  assert.ok(limiter.isBlocked('2001:0DB8::1:0:0:0:9', 'ana'));
  assert.ok(!limiter.isBlocked('2001:db8:0:2::1', 'ana'));
  // IPv4 tal como la da Node cuando escucha también en IPv6
  for (let i = 0; i < 10; i++) limiter.addAttempt('::ffff:192.0.2.1', 'ana');
  assert.ok(limiter.isBlocked('192.0.2.1', 'ana'));
  assert.ok(!limiter.isBlocked('::ffff:192.0.2.2', 'ana'));
});

test('muchos intentos desde sitios nuevos no borran los bloqueos', () => {
  const limiter = createLoginLimiter();
  for (let i = 0; i < 10; i++) limiter.addAttempt('192.0.2.1', 'ana');
  for (let i = 0; i < 5000; i++) limiter.addAttempt(`10.1.${i >> 8}.${i & 255}`, `nadie${i}`);
  assert.ok(limiter.isBlocked('192.0.2.1', 'ana'));
});

test('en la base de datos no hay contraseñas ni sesiones legibles', async () => {
  const { db, join } = setup();
  const token = await join('ana');
  const dump = JSON.stringify([
    db.prepare('SELECT * FROM user').all(),
    db.prepare('SELECT * FROM session').all(),
  ]);
  assert.ok(!dump.includes(PASSWORD) && !dump.includes(token));
});

test('sin sesión no se lee lo que se envía', async () => {
  const { api } = setup();
  for (const path of ['/api/items', '/api/password', '/api/delete-account']) {
    let chunks = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (chunks === 90) return controller.close();
        chunks += 1;
        controller.enqueue(new Uint8Array(100_000));
      },
    });
    const res = await api.request(path, { method: 'POST', body, duplex: 'half' } as RequestInit);
    assert.equal(res.status, 401);
    // El primer trozo se prepara al crear el envío, aunque nadie lo pida
    assert.ok(chunks <= 1, `${path}: ${chunks} trozos leídos`);
  }
});

test('cada persona solo ve lo suyo', async () => {
  const { call, join } = setup();
  const [ana, eva] = [await join('ana'), await join('eva')];
  await call('POST', '/api/items', { items: [place('ESP', 'lived', 10)] }, ana);
  assert.deepEqual((await call('GET', '/api/items', undefined, eva)).body.items, []);
  await call('POST', '/api/items', { items: [place('ESP', 'visited', 99)] }, eva);
  assert.deepEqual((await call('GET', '/api/items', undefined, ana)).body.items, [
    place('ESP', 'lived', 10),
  ]);
});

test('gana el cambio más reciente y los borrados se recuerdan', async () => {
  const { call, join } = setup();
  const ana = await join('ana');
  const save = (...items: unknown[]) => call('POST', '/api/items', { items }, ana);
  await save(place('ESP', 'visited', 20));
  await save(place('ESP', 'lived', 10));
  assert.deepEqual((await call('GET', '/api/items', undefined, ana)).body.items, [
    place('ESP', 'visited', 20),
  ]);
  await save(place('ESP', null, 30));
  assert.deepEqual((await call('GET', '/api/items', undefined, ana)).body.items, [
    place('ESP', null, 30),
  ]);
});

test('si un cambio no es válido no se guarda ninguno', async () => {
  const { call, join } = setup();
  const ana = await join('ana');
  const bad = [
    { ...place('FRA', 'visited', 1), kind: 'otro' },
    { ...place('FRA', 'visited', 1), updated_at: 1.5 },
    { ...place('FRA', 'visited', 1), data: 'texto' },
    { kind: 'place', id: 'FRA', updated_at: 1 },
    place('', 'visited', 1),
  ];
  for (const item of bad) {
    const { status } = await call(
      'POST',
      '/api/items',
      { items: [place('ESP', 'visited', 1), item] },
      ana,
    );
    assert.equal(status, 400);
  }
  assert.equal((await call('POST', '/api/items', {}, ana)).status, 400);
  assert.deepEqual((await call('GET', '/api/items', undefined, ana)).body.items, []);
});

test('cada persona tiene un máximo de 20 MB, contados en bytes', async () => {
  const { call, db, join } = setup();
  const [ana, eva] = [await join('ana'), await join('eva')];
  // «ñ» ocupa dos bytes: cada tanda son unos 9 MB
  const batch = (n: number) =>
    Array.from({ length: 95 }, (_, i) => ({
      ...place(`${n}-${i}`, 'x', 1),
      data: { name: 'ñ'.repeat(49_000) },
    }));
  const save = (items: unknown[], token = ana) => call('POST', '/api/items', { items }, token);
  assert.equal((await save(batch(1))).status, 204);
  assert.equal((await save(batch(2))).status, 204);
  const full = await save(batch(3));
  assert.deepEqual([full.status, full.body.error], [400, 'too_many_items']);
  assert.equal(db.prepare('SELECT count(*) FROM sync_item').pluck().get(), 190);
  assert.equal((await save(batch(1), eva)).status, 204);
});

test('quien ya pasa del máximo puede borrar, pero no guardar más', async () => {
  const { accounts, call, db, join } = setup();
  const ana = await join('ana');
  const insert = db.prepare("INSERT INTO sync_item VALUES (?, 'place', ?, ?, 1)");
  const data = JSON.stringify({ name: 'x'.repeat(1_000_000) });
  for (let i = 0; i < 25; i++) insert.run(accounts.findUser('ana')!.id, `P${i}`, data);
  const save = (item: unknown) => call('POST', '/api/items', { items: [item] }, ana);
  assert.equal((await save(place('ESP', 'visited', 2))).status, 400);
  assert.equal((await save(place('P0', null, 2))).status, 204);
});

test('Docker limita la memoria y los procesos', () => {
  const compose = fs.readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  assert.match(compose, /^\s*mem_limit: \d+m$/m);
  assert.match(compose, /^\s*pids_limit: \d+$/m);
});

test('cambiar la contraseña cierra las demás sesiones', async () => {
  const { call, join } = setup();
  const old = await join('ana');
  const wrong = await call(
    'POST',
    '/api/password',
    { current: 'no es esta', next: 'otra contraseña' },
    old,
  );
  assert.equal(wrong.status, 401);
  const { body } = await call(
    'POST',
    '/api/password',
    { current: PASSWORD, next: 'otra contraseña' },
    old,
  );
  assert.equal((await call('GET', '/api/items', undefined, old)).status, 401);
  assert.equal((await call('GET', '/api/items', undefined, body.token)).status, 200);
});

/** Se cambia la contraseña justo después de dar por buena la antigua, antes de seguir. */
function resetDuringNextLogin(accounts: ReturnType<typeof createAccounts>) {
  const { login } = accounts;
  const reset = { password: '' };
  accounts.login = async (...args) => {
    accounts.login = login;
    const user = await login(...args);
    reset.password = await accounts.resetPassword(user.id);
    return user;
  };
  return reset;
}

test('si la contraseña cambia mientras se entra con la antigua, no se abre sesión', async () => {
  const { accounts, call, db, form, join } = setup();
  await join('boss', true);
  const countSessions = () => db.prepare('SELECT count(*) FROM session').pluck().get();

  const reset = resetDuringNextLogin(accounts);
  const app = await call('POST', '/api/login', { username: 'boss', password: PASSWORD });
  assert.deepEqual([app.status, app.body.error], [401, 'wrong_credentials']);
  assert.equal(countSessions(), 0);

  resetDuringNextLogin(accounts);
  const admin = await form('/login', { username: 'boss', password: reset.password });
  assert.deepEqual([admin.status, admin.headers.get('Set-Cookie')], [401, null]);
  assert.equal(countSessions(), 0);
});

test('un cambio hecho con la contraseña antigua no sustituye a la nueva', async () => {
  const { accounts, call, join } = setup();
  const ana = await join('ana');
  const reset = resetDuringNextLogin(accounts);
  const change = { current: PASSWORD, next: 'la del intruso' };
  const res = await call('POST', '/api/password', change, ana);
  assert.deepEqual([res.status, res.body.error], [401, 'wrong_credentials']);
  const login = (password: string) => call('POST', '/api/login', { username: 'ana', password });
  assert.equal((await login('la del intruso')).status, 401);
  assert.equal((await login(reset.password)).status, 200);
});

test('no se puede eliminar la cuenta con una contraseña que acaba de cambiar', async () => {
  const { accounts, call, join } = setup();
  const ana = await join('ana');
  resetDuringNextLogin(accounts);
  const res = await call('POST', '/api/delete-account', { password: PASSWORD }, ana);
  assert.equal(res.status, 401);
  assert.ok(accounts.findUser('ana'));
});

test('al eliminar la cuenta se borra todo, salvo si es el único administrador', async () => {
  const { call, join, db } = setup();
  const [boss, ana] = [await join('boss', true), await join('ana')];
  await call('POST', '/api/items', { items: [place('ESP', 'visited', 1)] }, ana);
  assert.equal(
    (await call('POST', '/api/delete-account', { password: PASSWORD }, ana)).status,
    204,
  );
  assert.equal(db.prepare('SELECT count(*) FROM sync_item').pluck().get(), 0);
  assert.equal(db.prepare('SELECT count(*) FROM session').pluck().get(), 1);
  const last = await call('POST', '/api/delete-account', { password: PASSWORD }, boss);
  assert.equal(last.body.error, 'last_admin');
});

test('en la administración solo entran administradores', async () => {
  const { join, form, admin } = setup();
  const token = await join('ana');
  await join('boss', true);
  assert.equal((await form('/login', { username: 'ana', password: PASSWORD })).status, 403);
  // Sin sesión, o con la sesión de la app, solo se ve el formulario de entrada
  for (const cookie of ['', `volta_admin=${token}`]) {
    const res = await admin.request('/', { headers: { Cookie: cookie } });
    const body = await res.text();
    assert.ok(body.includes('Entrar') && !body.includes('boss'));
  }
});

test('invitar, poner otra contraseña y borrar desde la administración', async () => {
  const { join, form, adminCookie, call, accounts } = setup();
  await join('boss', true);
  await join('ana');
  const cookie = await adminCookie('boss');
  const codeIn = async (res: Response) => (await res.text()).match(/<code>([^<]+)<\/code>/)![1];

  const code = await codeIn(await form('/invitations', { note: '<b>Eva</b>' }, cookie));
  assert.equal(
    (await call('POST', '/api/register', { code, username: 'eva', password: PASSWORD })).status,
    201,
  );

  const ana = accounts.findUser('ana')!;
  const password = await codeIn(await form(`/users/${ana.id}/password`, {}, cookie));
  assert.equal((await call('POST', '/api/login', { username: 'ana', password })).status, 200);

  const question = await form(`/users/${ana.id}/delete`, {}, cookie);
  assert.match(await question.text(), /¿Borrar a ana\?/);
  assert.ok(accounts.findUser('ana'));
  await form(`/users/${ana.id}/delete`, { confirm: '1' }, cookie);
  assert.equal(accounts.findUser('ana'), null);
});

test('Docker solo abre los puertos en el propio servidor y se fía de la IP que da Cloudflare', () => {
  const compose = fs.readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  const ports = [...compose.matchAll(/^\s*- '(\d[^']+)'/gm)].map(([, port]) => port);
  // La cabecera solo es de fiar si no se puede llegar al 8080 sin pasar por el túnel
  assert.deepEqual(ports, [
    '127.0.0.1:${VOLTA_PORT:-8080}:8080',
    '127.0.0.1:${VOLTA_ADMIN_PORT:-8081}:8081',
  ]);
  assert.match(compose, /^\s*CLIENT_IP_HEADER: 'CF-Connecting-IP'$/m);
});

test('la administración escapa los textos y rechaza formularios de otras webs', async () => {
  const { join, form, adminCookie, accounts, admin } = setup();
  await join('boss', true);
  const cookie = await adminCookie('boss');
  await form('/invitations', { note: '<script>x</script>' }, cookie);
  const body = await (await admin.request('/', { headers: { Cookie: cookie } })).text();
  assert.ok(body.includes('&lt;script&gt;') && !body.includes('<script>'));

  const before = accounts.listInvitations().length;
  const res = await form('/invitations', { note: 'x' }, cookie, 'http://otra-web');
  assert.equal(res.status, 403);
  assert.equal(accounts.listInvitations().length, before);
});
