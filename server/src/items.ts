// Lugares marcados y viajes de cada usuario. El servidor los guarda sin interpretarlos; quien sabe lo
// que significan es la app. La otra mitad está en src/features/sync/syncOnce.ts.
import { AccountError } from './accounts.ts';
import type { Db } from './db.ts';

export interface Item {
  kind: 'place' | 'trip';
  id: string;
  /** `null` si se ha borrado. */
  data: object | null;
  updated_at: number;
}

const MAX_BATCH = 1000;
const MAX_DATA_LENGTH = 50_000;
// Hay unos 36.000 lugares que se pueden marcar
const MAX_ITEMS_PER_USER = 50_000;
// Marcarlos todos ocupa unos 2 MB; el resto es para los viajes
const MAX_BYTES_PER_USER = 20_000_000;

function isItem(value: unknown): value is Item {
  if (typeof value !== 'object' || value === null) return false;
  const { kind, id, data, updated_at } = value as Record<string, unknown>;
  return (
    (kind === 'place' || kind === 'trip') &&
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 100 &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    JSON.stringify(data).length <= MAX_DATA_LENGTH &&
    Number.isSafeInteger(updated_at) &&
    (updated_at as number) >= 0
  );
}

export function createItems(db: Db) {
  // Gana el cambio más reciente: uno antiguo que llega tarde se ignora
  const upsert = db.prepare(
    `INSERT INTO sync_item (user_id, kind, id, data, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, kind, id) DO UPDATE
     SET data = excluded.data, updated_at = excluded.updated_at
     WHERE excluded.updated_at > sync_item.updated_at`,
  );
  const usage = db.prepare<[string], { items: number; bytes: number }>(
    `SELECT count(*) AS items, coalesce(sum(octet_length(id) + coalesce(octet_length(data), 0)), 0) AS bytes
     FROM sync_item WHERE user_id = ?`,
  );
  const list = db.prepare<[string], Omit<Item, 'data'> & { data: string | null }>(
    'SELECT kind, id, data, updated_at FROM sync_item WHERE user_id = ?',
  );

  return {
    /** Guarda los cambios. Si uno no es válido, no guarda ninguno. */
    save: db.transaction((userId: string, items: unknown) => {
      if (!Array.isArray(items) || items.length > MAX_BATCH || !items.every(isItem)) {
        throw new AccountError(400, 'invalid_items');
      }
      const before = usage.get(userId)!;
      for (const { kind, id, data, updated_at } of items) {
        upsert.run(userId, kind, id, data && JSON.stringify(data), updated_at);
      }
      // Quien ya se ha pasado puede borrar: solo se rechaza lo que ocupa más que antes
      const after = usage.get(userId)!;
      if (
        (after.items > MAX_ITEMS_PER_USER && after.items > before.items) ||
        (after.bytes > MAX_BYTES_PER_USER && after.bytes > before.bytes)
      ) {
        throw new AccountError(400, 'too_many_items');
      }
    }),
    list: (userId: string): Item[] =>
      list
        .all(userId)
        .map((row) => ({ ...row, data: row.data === null ? null : JSON.parse(row.data) })),
  };
}

export type Items = ReturnType<typeof createItems>;
