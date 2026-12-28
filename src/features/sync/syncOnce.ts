// Sincronización de los lugares marcados y los viajes con la cuenta.
//
// La app funciona siempre con la base de datos del móvil. La tabla `sync_item` apunta cuándo cambió
// cada cosa y si falta enviarlo; la mantienen los triggers de src/db/schema.ts. Al sincronizar se
// envía lo pendiente y se baja todo (son pocos cientos de filas). Gana el cambio más reciente.
import type { SQLiteDatabase } from 'expo-sqlite';

import { isStatus, isTrip } from '@/features/settings/backup';

export interface SyncItem {
  kind: 'place' | 'trip';
  id: string;
  /** `null` si se ha borrado. */
  data: unknown;
  updated_at: number;
}

export interface Remote {
  /** Guarda los cambios, salvo los que sean más antiguos que lo que ya haya. */
  push: (items: SyncItem[]) => Promise<void>;
  pull: () => Promise<SyncItem[]>;
}

const PUSH_SIZE = 500;

interface PendingRow {
  kind: SyncItem['kind'];
  id: string;
  updated_at: number;
  status: string | null;
  name: string | null;
  start_date: string;
  end_date: string;
  places: string;
}

async function pendingItems(db: SQLiteDatabase): Promise<SyncItem[]> {
  const rows = await db.getAllAsync<PendingRow>(`
    SELECT s.kind, s.id, s.updated_at, c.status, t.name, t.start_date, t.end_date, t.places
    FROM sync_item s
    LEFT JOIN country_status c ON s.kind = 'place' AND c.country_id = s.id
    LEFT JOIN trip t ON s.kind = 'trip' AND t.id = s.id
    WHERE s.dirty = 1
  `);
  return rows.map((row) => {
    let data: unknown = null;
    if (row.status !== null) data = { status: row.status };
    if (row.name !== null) {
      data = {
        name: row.name,
        startDate: row.start_date,
        endDate: row.end_date,
        places: JSON.parse(row.places),
      };
    }
    return { kind: row.kind, id: row.id, data, updated_at: row.updated_at };
  });
}

/** Guarda en el móvil un cambio de la cuenta. Devuelve `false` si no se entiende. */
async function applyItem(db: SQLiteDatabase, item: SyncItem): Promise<boolean> {
  const { kind, id, data } = item;
  if (kind === 'place') {
    const status = (data as { status?: unknown } | null)?.status;
    if (data === null) {
      await db.runAsync('DELETE FROM country_status WHERE country_id = ?', id);
    } else if (isStatus(status)) {
      await db.runAsync(
        `INSERT INTO country_status (country_id, status) VALUES (?, ?)
         ON CONFLICT(country_id) DO UPDATE SET status = excluded.status`,
        id,
        status,
      );
    } else return false;
  } else if (kind === 'trip') {
    const trip = { ...(data as object | null), id };
    if (data === null) {
      await db.runAsync('DELETE FROM trip WHERE id = ?', id);
    } else if (isTrip(trip)) {
      await db.runAsync(
        `INSERT INTO trip (id, name, start_date, end_date, places) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, start_date = excluded.start_date,
           end_date = excluded.end_date, places = excluded.places`,
        id,
        trip.name,
        trip.startDate,
        trip.endDate,
        JSON.stringify(trip.places),
      );
    } else return false;
  } else return false;
  // Los triggers lo han apuntado como un cambio hecho en este móvil: se corrige
  await db.runAsync(
    `INSERT INTO sync_item (kind, id, updated_at, dirty) VALUES (?, ?, ?, 0)
     ON CONFLICT(kind, id) DO UPDATE SET updated_at = excluded.updated_at, dirty = 0`,
    kind,
    id,
    item.updated_at,
  );
  return true;
}

/**
 * Envía y recibe los cambios. Devuelve si ha cambiado algo en el móvil. Si se cancela con `signal`,
 * falla sin aplicar la respuesta que estuviera esperando.
 */
export async function syncOnce(
  db: SQLiteDatabase,
  remote: Remote,
  signal?: AbortSignal,
): Promise<boolean> {
  const checkNotCancelled = () => {
    if (signal?.aborted) throw new Error('Sincronización cancelada');
  };
  const pending = await pendingItems(db);
  checkNotCancelled();
  for (let i = 0; i < pending.length; i += PUSH_SIZE) {
    const batch = pending.slice(i, i + PUSH_SIZE);
    await remote.push(batch);
    checkNotCancelled();
    for (const { kind, id, updated_at } of batch) {
      // Si se ha vuelto a cambiar mientras se enviaba, sigue pendiente
      await db.runAsync(
        'UPDATE sync_item SET dirty = 0 WHERE kind = ? AND id = ? AND updated_at = ?',
        kind,
        id,
        updated_at,
      );
    }
  }

  const items = await remote.pull();
  checkNotCancelled();
  let changed = false;
  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<Omit<SyncItem, 'data'>>(
      'SELECT kind, id, updated_at FROM sync_item',
    );
    const local = new Map(rows.map((row) => [`${row.kind}/${row.id}`, row.updated_at]));
    for (const item of items) {
      if (item.updated_at <= (local.get(`${item.kind}/${item.id}`) ?? -1)) continue;
      if (await applyItem(db, item)) changed = true;
    }
    // Lo que el servidor no tiene, o tiene más antiguo, se le vuelve a enviar la próxima vez. Pasa si
    // se ha restaurado una copia de seguridad suya
    const remoteTimes = new Map(items.map((item) => [`${item.kind}/${item.id}`, item.updated_at]));
    for (const { kind, id, updated_at } of rows) {
      if (updated_at > (remoteTimes.get(`${kind}/${id}`) ?? -1)) {
        await db.runAsync('UPDATE sync_item SET dirty = 1 WHERE kind = ? AND id = ?', kind, id);
      }
    }
  });
  return changed;
}

/** Prepara los datos del móvil para otra cuenta: hay que enviarlos todos. */
export async function markAllPending(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    // Lo que se borró con la cuenta anterior no se debe borrar en la nueva
    await db.runAsync(`
      DELETE FROM sync_item WHERE
        (kind = 'place' AND id NOT IN (SELECT country_id FROM country_status)) OR
        (kind = 'trip' AND id NOT IN (SELECT id FROM trip))
    `);
    await db.runAsync('UPDATE sync_item SET dirty = 1');
  });
}

/** Vacía el móvil sin que cuente como borrado en la cuenta. */
export async function clearLocal(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM country_status');
    await db.runAsync('DELETE FROM trip');
    await db.runAsync('DELETE FROM sync_item');
  });
}
