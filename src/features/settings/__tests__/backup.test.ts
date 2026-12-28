import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync } from 'node:sqlite';

import { migrateDatabase } from '@/db/schema';

import { type Backup, parseBackup, restoreBackup, serializeBackup } from '../backup';

const BACKUP: Backup = {
  statuses: { ESP: 'lived', 'ES-AN': 'visited', 'city-3128760': 'wantToVisit' },
  trips: [
    { id: 't1', name: "L'été", startDate: '2025-08-12', endDate: '2025-08-20', places: ['ITA'] },
  ],
  preferences: { theme: 'dark' },
};

/** Base de datos real en memoria con la misma forma que la de expo-sqlite. */
function openDatabase() {
  const raw = new DatabaseSync(':memory:');
  const db = {
    getFirstAsync: async (sql: string) => raw.prepare(sql).get() ?? null,
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, ...params: string[]) => raw.prepare(sql).run(...params),
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  const rows = (table: string) => raw.prepare(`SELECT * FROM ${table}`).all();
  return { db, rows };
}

it('lo exportado se lee igual', () => {
  expect(parseBackup(serializeBackup(BACKUP, '2026-12-26'))).toEqual(BACKUP);
});

it('rechaza lo que no es una copia válida', () => {
  const broken = (changes: object) =>
    JSON.stringify({ app: 'volta', version: 1, ...BACKUP, ...changes });
  expect(() => parseBackup('hola')).toThrow('no es una copia');
  expect(() => parseBackup('{"app":"otra"}')).toThrow('no es una copia');
  expect(() => parseBackup(broken({ version: 2 }))).toThrow('más nueva');
  expect(() => parseBackup(broken({ statuses: { ESP: 'x' } }))).toThrow('dañada');
  expect(() => parseBackup(broken({ trips: [{ id: 't' }] }))).toThrow('dañada');
  const wrongDates = { ...BACKUP.trips[0], startDate: '2025-02-31' };
  expect(() => parseBackup(broken({ trips: [wrongDates] }))).toThrow('dañada');
});

it('cargar una copia sustituye lo que había', async () => {
  const { db, rows } = openDatabase();
  await migrateDatabase(db);
  await db.runAsync("INSERT INTO country_status VALUES ('FRA', 'visited')");
  await restoreBackup(db, BACKUP);
  expect(rows('country_status')).toHaveLength(3);
  expect(rows('country_status')).not.toContainEqual(expect.objectContaining({ country_id: 'FRA' }));
  expect(rows('trip')).toEqual([expect.objectContaining({ name: "L'été", places: '["ITA"]' })]);
});

it('si la carga falla a medias, se conserva lo anterior', async () => {
  const { db, rows } = openDatabase();
  await migrateDatabase(db);
  await db.runAsync("INSERT INTO country_status VALUES ('FRA', 'visited')");
  const duplicated = { ...BACKUP, trips: [BACKUP.trips[0], BACKUP.trips[0]] };
  await expect(restoreBackup(db, duplicated)).rejects.toThrow();
  expect(rows('country_status')).toEqual([{ country_id: 'FRA', status: 'visited' }]);
});
