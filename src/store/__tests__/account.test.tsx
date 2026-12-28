import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync } from 'node:sqlite';
import { useEffect } from 'react';
import { Alert } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { migrateDatabase } from '@/db/schema';
import type { SyncItem } from '@/features/sync/syncOnce';
import { AccountProvider, useAccount } from '@/store/account';
import { CountryStatusProvider } from '@/store/countryStatus';
import { TripsProvider } from '@/store/trips';

let mockDb: SQLiteDatabase;
const mockSecure = new Map<string, string>();
const mockStorage = new Map<string, string>();
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockStorage.get(key) ?? null,
    setItemSync: (key: string, value: string) => void mockStorage.set(key, value),
    removeItemSync: (key: string) => void mockStorage.delete(key),
  },
}));
jest.mock('expo-secure-store', () => ({
  getItem: (key: string) => mockSecure.get(key) ?? null,
  setItem: (key: string, value: string) => void mockSecure.set(key, value),
  deleteItemAsync: async (key: string) => void mockSecure.delete(key),
}));

const place = (id: string, status: string | null, updated_at: number): SyncItem => ({
  kind: 'place',
  id,
  data: status && { status },
  updated_at,
});

/** Un servidor por cuenta: https://a y https://b. */
function servers() {
  const items = { a: new Map<string, SyncItem>(), b: new Map<string, SyncItem>() };
  /** Si se pone, las descargas de A esperan a que se resuelva. */
  const slow = { a: null as Promise<void> | null, waiting: 0 };
  const network = { offline: false, loggedOut: [] as string[] };
  const answer = async (url: string, init: RequestInit): Promise<unknown> => {
    const { hostname, pathname } = new URL(url);
    const name = hostname as 'a' | 'b';
    if (pathname === '/api/login') return { token: `token-${name}`, id: name, username: name };
    if (pathname === '/api/logout') {
      network.loggedOut.push((init.headers as Record<string, string>).Authorization);
    }
    if (pathname !== '/api/items') return null;
    if (init.method === 'POST') {
      for (const item of (JSON.parse(init.body as string) as { items: SyncItem[] }).items) {
        const old = items[name].get(item.id);
        if (item.updated_at > (old?.updated_at ?? -1)) items[name].set(item.id, item);
      }
      return null;
    }
    const found = [...items[name].values()];
    if (name === 'a' && slow.a) {
      slow.waiting += 1;
      await slow.a;
    }
    return { items: found };
  };
  global.fetch = jest.fn(
    (url: string, init: RequestInit) =>
      new Promise((resolve, reject) => {
        if (network.offline) return reject(new Error('sin red'));
        init.signal?.addEventListener('abort', () => reject(new Error('cancelada')));
        answer(url, init).then((data) =>
          resolve({ status: 200, text: async () => JSON.stringify(data) }),
        );
      }),
  ) as never;
  return { items, network, slow };
}

let account: ReturnType<typeof useAccount>;
function Probe() {
  const value = useAccount();
  useEffect(() => {
    account = value;
  }, [value]);
  return null;
}

let raw: DatabaseSync;
let tree: ReactTestRenderer;
const places = () =>
  Object.fromEntries(
    raw
      .prepare('SELECT * FROM country_status ORDER BY country_id')
      .all()
      .map((row) => [row.country_id, row.status]),
  );
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 100))));

/** El móvil con la sesión de A abierta y sus datos. */
async function openAppAsA() {
  mockSecure.clear();
  mockStorage.clear();
  mockSecure.set(
    'server-session',
    JSON.stringify({ url: 'https://a', id: 'a', username: 'a', token: 'token-a' }),
  );
  mockStorage.set('sync-owner', 'a');
  raw = new DatabaseSync(':memory:');
  mockDb = {
    getFirstAsync: async (sql: string) => raw.prepare(sql).get() ?? null,
    getAllAsync: async (sql: string) => raw.prepare(sql).all(),
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, ...params: string[]) => raw.prepare(sql).run(...params),
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      await task();
      raw.exec('COMMIT');
    },
  } as unknown as SQLiteDatabase;
  await migrateDatabase(mockDb);
  await startApp();
}

async function startApp() {
  await act(async () => {
    tree = create(
      <CountryStatusProvider>
        <TripsProvider>
          <AccountProvider>
            <Probe />
          </AccountProvider>
        </TripsProvider>
      </CountryStatusProvider>,
    );
  });
}

/** Cierra la sesión de A, entra con B y contesta a la pregunta sobre los datos que ya había. */
async function switchToB(answer: 'Quitarlos' | 'Añadirlos') {
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _text, buttons) => {
    buttons!.find((button) => button.text === answer)!.onPress!();
  });
  await act(async () => account.logout());
  await act(() => account.login('https://b', 'b', 'contraseña'));
  await settle();
}

afterEach(() => {
  act(() => tree.unmount());
  jest.restoreAllMocks();
});

it('una respuesta que llega tras cambiar de cuenta no toca los datos de la nueva', async () => {
  const { items, slow } = servers();
  await openAppAsA();
  // A tiene un lugar suyo y borró uno que B sí tiene
  items.a.set('ESP', place('ESP', 'visited', 2000));
  items.a.set('FRA', place('FRA', null, 2000));
  items.b.set('FRA', place('FRA', 'lived', 1000));
  let release!: () => void;
  slow.a = new Promise((resolve) => (release = resolve));
  await act(async () => void account.sync());
  await settle();
  expect(slow.waiting).toBe(1);

  await switchToB('Quitarlos');
  release();
  await settle();
  await act(() => account.sync());

  expect(places()).toEqual({ FRA: 'lived' });
  expect([...items.b.values()]).toEqual([place('FRA', 'lived', 1000)]);
  expect(account.syncing).toBe(false);
});

it('lo que se marca con la cuenta nueva no se envía a la anterior', async () => {
  const { items, slow } = servers();
  await openAppAsA();
  let release!: () => void;
  slow.a = new Promise((resolve) => (release = resolve));
  await act(async () => void account.sync());
  await settle();

  await switchToB('Quitarlos');
  raw.exec("INSERT INTO country_status VALUES ('JPN', 'visited')");
  await act(async () => void account.sync());
  release();
  await settle();

  expect([...items.a.keys()]).toEqual([]);
  expect([...items.b.keys()]).toEqual(['JPN']);
});

it('al añadir los datos a la cuenta nueva se envían todos, aunque hubiera un envío a medias', async () => {
  const { items, slow } = servers();
  await openAppAsA();
  raw.exec("INSERT INTO country_status VALUES ('ITA', 'visited')");
  let release!: () => void;
  slow.a = new Promise((resolve) => (release = resolve));
  await act(async () => void account.sync());
  await settle();

  await switchToB('Añadirlos');
  release();
  await settle();

  expect(items.b.get('ITA')?.data).toEqual({ status: 'visited' });
  expect(places()).toEqual({ ITA: 'visited' });
});

it('si se cierra la sesión sin conexión, se cierra en el servidor más tarde', async () => {
  const { network } = servers();
  await openAppAsA();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  network.offline = true;
  await act(async () => account.logout());
  await settle();
  expect(account.session).toBeNull();
  expect(network.loggedOut).toEqual([]);

  // Al volver a abrir la app sigue sin haber conexión; la siguiente vez, sí
  for (const offline of [true, false]) {
    act(() => tree.unmount());
    network.offline = offline;
    await startApp();
    await settle();
  }
  expect(network.loggedOut).toEqual(['Bearer token-a']);

  act(() => tree.unmount());
  await startApp();
  await settle();
  expect(network.loggedOut).toHaveLength(1);
});
