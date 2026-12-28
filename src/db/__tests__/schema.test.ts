import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync } from 'node:sqlite';

import { migrateDatabase } from '../schema';

const adapt = (db: DatabaseSync) =>
  ({
    getFirstAsync: async (sql: string) => db.prepare(sql).get() ?? null,
    execAsync: async (sql: string) => db.exec(sql),
  }) as unknown as SQLiteDatabase;

it('crea las tablas la primera vez y después no toca nada', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateDatabase(adapt(db));
  db.exec("INSERT INTO country_status VALUES ('ESP', 'lived')");
  await migrateDatabase(adapt(db));
  expect(db.prepare('SELECT * FROM country_status').all()).toHaveLength(1);
  expect(db.prepare('SELECT * FROM trip').all()).toEqual([]);
  // Lo marcado queda pendiente de enviar al servidor
  expect(db.prepare('SELECT kind, id, dirty FROM sync_item').all()).toEqual([
    { kind: 'place', id: 'ESP', dirty: 1 },
  ]);
});
