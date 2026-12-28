import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync } from 'node:sqlite';

import { migrateDatabase } from '@/db/schema';

import { clearLocal, markAllPending, type Remote, type SyncItem, syncOnce } from '../syncOnce';

/** Un móvil: base de datos real en memoria con la misma forma que la de expo-sqlite. */
async function phone() {
  const raw = new DatabaseSync(':memory:');
  const db = {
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
  await migrateDatabase(db);
  return {
    db,
    mark: (id: string, status: string) =>
      raw
        .prepare(
          `INSERT INTO country_status VALUES (?, ?)
           ON CONFLICT(country_id) DO UPDATE SET status = excluded.status`,
        )
        .run(id, status),
    unmark: (id: string) => raw.prepare('DELETE FROM country_status WHERE country_id = ?').run(id),
    addTrip: (id: string, name: string) =>
      raw
        .prepare("INSERT INTO trip VALUES (?, ?, '2025-01-01', '2025-01-05', '[\"ITA\"]')")
        .run(id, name),
    places: () =>
      Object.fromEntries(
        raw
          .prepare('SELECT * FROM country_status ORDER BY country_id')
          .all()
          .map((row) => [row.country_id, row.status]),
      ),
    trips: () => raw.prepare('SELECT name, places FROM trip').all(),
    pending: () => raw.prepare('SELECT id FROM sync_item WHERE dirty = 1').all().length,
  };
}

/** Imita el servidor, incluido que ignora los cambios más antiguos. */
function server() {
  const items = new Map<string, SyncItem>();
  const remote: Remote = {
    push: async (batch) => {
      for (const item of batch) {
        const key = `${item.kind}/${item.id}`;
        if (item.updated_at > (items.get(key)?.updated_at ?? -1)) items.set(key, item);
      }
    },
    pull: async () => JSON.parse(JSON.stringify([...items.values()])),
  };
  return { remote, items };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

it('junta lo de dos móviles y después no queda nada pendiente', async () => {
  const [a, b, { remote }] = [await phone(), await phone(), server()];
  a.mark('ESP', 'lived');
  a.addTrip('t1', 'Roma');
  b.mark('FRA', 'visited');
  await syncOnce(a.db, remote);
  expect(await syncOnce(b.db, remote)).toBe(true);
  expect(await syncOnce(a.db, remote)).toBe(true);
  expect(a.places()).toEqual({ ESP: 'lived', FRA: 'visited' });
  expect(b.places()).toEqual(a.places());
  expect(b.trips()).toEqual(a.trips());
  expect([a.pending(), b.pending()]).toEqual([0, 0]);
  expect(await syncOnce(a.db, remote)).toBe(false);
});

it('gana el cambio más reciente aunque el antiguo se envíe después', async () => {
  const [a, b, { remote }] = [await phone(), await phone(), server()];
  b.mark('ESP', 'wantToVisit'); // Sin conexión: se enviará tarde
  await tick();
  a.mark('ESP', 'visited');
  await syncOnce(a.db, remote);
  await syncOnce(b.db, remote);
  await syncOnce(a.db, remote);
  expect([a.places(), b.places()]).toEqual([{ ESP: 'visited' }, { ESP: 'visited' }]);
});

it('lo borrado en un móvil se borra en el otro', async () => {
  const [a, b, { remote }] = [await phone(), await phone(), server()];
  a.mark('ESP', 'visited');
  await syncOnce(a.db, remote);
  await syncOnce(b.db, remote);
  await tick();
  b.unmark('ESP');
  await syncOnce(b.db, remote);
  await syncOnce(a.db, remote);
  expect(a.places()).toEqual({});
});

it('lo que cambia mientras se envía sigue pendiente', async () => {
  const [a, { remote, items }] = [await phone(), server()];
  a.mark('ESP', 'visited');
  await syncOnce(a.db, {
    ...remote,
    push: async (batch) => {
      await remote.push(batch);
      a.mark('ESP', 'lived');
    },
  });
  expect(a.places()).toEqual({ ESP: 'lived' });
  expect(a.pending()).toBe(1);
  await syncOnce(a.db, remote);
  expect(items.get('place/ESP')!.data).toEqual({ status: 'lived' });
});

it('sin conexión no se pierde nada y se envía más tarde', async () => {
  const [a, { remote, items }] = [await phone(), server()];
  a.mark('ESP', 'visited');
  const offline = { ...remote, push: () => Promise.reject(new Error('sin red')) };
  await expect(syncOnce(a.db, offline)).rejects.toThrow('sin red');
  expect(a.pending()).toBe(1);
  await syncOnce(a.db, remote);
  expect(items.size).toBe(1);
});

it('si el servidor pierde datos, el móvil se los devuelve', async () => {
  const [a, { remote, items }] = [await phone(), server()];
  a.mark('ESP', 'visited');
  a.mark('FRA', 'visited');
  await syncOnce(a.db, remote);
  items.delete('place/ESP');
  await syncOnce(a.db, remote);
  expect(a.places()).toEqual({ ESP: 'visited', FRA: 'visited' });
  expect(a.pending()).toBe(1);
  await syncOnce(a.db, remote);
  expect(items.size).toBe(2);
});

it('si se cancela no aplica la respuesta, aunque llegue', async () => {
  const [a, { remote, items }] = [await phone(), server()];
  items.set('x', { kind: 'place', id: 'ESP', data: { status: 'visited' }, updated_at: 1 });
  const controller = new AbortController();
  const late: Remote = {
    ...remote,
    pull: async () => {
      controller.abort();
      return remote.pull();
    },
  };
  await expect(syncOnce(a.db, late, controller.signal)).rejects.toThrow('cancelada');
  expect(a.places()).toEqual({});
});

it('ignora datos que no entiende', async () => {
  const [a, { remote, items }] = [await phone(), server()];
  items.set('x', { kind: 'place', id: 'ESP', data: { status: 'otro' }, updated_at: 9e12 });
  items.set('y', { kind: 'trip', id: 't', data: { name: 'x' }, updated_at: 9e12 });
  expect(await syncOnce(a.db, remote)).toBe(false);
  expect(a.places()).toEqual({});
});

it('al cambiar de cuenta se pueden llevar los datos o quitarlos del móvil', async () => {
  const [a, first, second] = [await phone(), server(), server()];
  a.mark('ESP', 'visited');
  a.mark('FRA', 'visited');
  a.unmark('FRA');
  await syncOnce(a.db, first.remote);

  await markAllPending(a.db);
  await syncOnce(a.db, second.remote);
  expect([...second.items.keys()]).toEqual(['place/ESP']);

  await clearLocal(a.db);
  await syncOnce(a.db, second.remote);
  expect(a.places()).toEqual({ ESP: 'visited' });
});
