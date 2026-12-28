// Copia de seguridad: un fichero JSON con los lugares marcados, los viajes y las preferencias.
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Trip } from '@/features/trips/trips';
import { fromIsoDate, toIsoDate } from '@/lib/dates';
import type { CountryStatus } from '@/store/countryStatus';

const APP = 'volta';
const VERSION = 1;

export interface Backup {
  statuses: Record<string, CountryStatus>;
  trips: Trip[];
  /** Tal cual estaban guardadas; se validan al leerlas (`parsePreferences`). */
  preferences: unknown;
}

/** Error con un mensaje pensado para enseñárselo al usuario. */
export class BackupError extends Error {}

export const serializeBackup = (backup: Backup, exportedAt: string): string =>
  JSON.stringify({ app: APP, version: VERSION, exportedAt, ...backup }, null, 2);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === 'string';
const isDate = (value: unknown): value is string =>
  isText(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) && toIsoDate(fromIsoDate(value)) === value;

const STATUSES: ReadonlySet<unknown> = new Set<unknown>([
  'visited',
  'wantToVisit',
  'lived',
] satisfies CountryStatus[]);

export const isStatus = (value: unknown): value is CountryStatus => STATUSES.has(value);

export function isTrip(value: unknown): value is Trip {
  return (
    isObject(value) &&
    isText(value.id) &&
    value.id !== '' &&
    isText(value.name) &&
    isDate(value.startDate) &&
    isDate(value.endDate) &&
    value.startDate <= value.endDate &&
    Array.isArray(value.places) &&
    value.places.every(isText)
  );
}

/** Lee una copia. Si algo no cuadra falla entera: mejor eso que restaurar datos a medias. */
export function parseBackup(json: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    data = null;
  }
  if (!isObject(data) || data.app !== APP) {
    throw new BackupError('Este archivo no es una copia de seguridad de Volta.');
  }
  if (typeof data.version !== 'number' || data.version > VERSION) {
    throw new BackupError('Esta copia es de una versión más nueva de la app. Actualízala primero.');
  }
  const { statuses, trips, preferences } = data;
  if (
    !isObject(statuses) ||
    !Object.values(statuses).every(isStatus) ||
    !Array.isArray(trips) ||
    !trips.every(isTrip)
  ) {
    throw new BackupError('La copia de seguridad está dañada.');
  }
  return {
    statuses: statuses as Record<string, CountryStatus>,
    trips: trips.map(({ id, name, startDate, endDate, places }) => ({
      id,
      name,
      startDate,
      endDate,
      places,
    })),
    preferences,
  };
}

/** Sustituye todo lo guardado por la copia. Si falla algo, se queda como estaba. */
export async function restoreBackup(db: SQLiteDatabase, backup: Backup): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM country_status');
    await db.runAsync('DELETE FROM trip');
    for (const [id, status] of Object.entries(backup.statuses)) {
      await db.runAsync(
        'INSERT INTO country_status (country_id, status) VALUES (?, ?)',
        id,
        status,
      );
    }
    for (const trip of backup.trips) {
      await db.runAsync(
        'INSERT INTO trip (id, name, start_date, end_date, places) VALUES (?, ?, ?, ?, ?)',
        trip.id,
        trip.name,
        trip.startDate,
        trip.endDate,
        JSON.stringify(trip.places),
      );
    }
  });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** «12 lugares y 1 viaje». */
export const describeBackup = ({ statuses, trips }: Pick<Backup, 'statuses' | 'trips'>): string =>
  `${plural(Object.keys(statuses).length, 'lugar', 'lugares')} y ${plural(trips.length, 'viaje', 'viajes')}`;
