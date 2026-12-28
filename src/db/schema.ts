// Esquema de la base de datos local (SQLite, vía expo-sqlite).
//
// Migraciones basadas en `PRAGMA user_version`, tal y como recomienda la documentación de
// expo-sqlite: se compara la versión guardada en la base de datos con `DB_VERSION` y solo se
// ejecuta el SQL que falte. Para añadir un cambio de esquema en el futuro: sube `DB_VERSION`
// y añade un nuevo `if (version < N) { ... }` antes de actualizar el PRAGMA.
import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'volta.db';

const DB_VERSION = 1;

// Cada cambio, venga de donde venga, se apunta en `sync_item` para enviarlo a la cuenta. La fecha
// siempre avanza, aunque el reloj del móvil vaya retrasado respecto al de otro
const NOW_MS = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";
const trackChanges = (table: string, kind: string, idColumn: string) =>
  (['INSERT', 'UPDATE', 'DELETE'] as const)
    .map(
      (event) => `
        CREATE TRIGGER ${table}_${event.toLowerCase()} AFTER ${event} ON ${table} BEGIN
          INSERT INTO sync_item (kind, id, updated_at, dirty)
          VALUES ('${kind}', ${event === 'DELETE' ? 'OLD' : 'NEW'}.${idColumn}, ${NOW_MS}, 1)
          ON CONFLICT(kind, id) DO UPDATE
          SET updated_at = max(excluded.updated_at, updated_at + 1), dirty = 1;
        END;
      `,
    )
    .join('');

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version >= DB_VERSION) return;

  if (version < 1) {
    // En `trip`, las fechas son texto ISO (AAAA-MM-DD) y `places` una lista JSON de ids de lugares.
    // En `sync_item`, `dirty` es que falta enviarlo. Lo borrado también se queda ahí, para borrarlo en
    // los otros móviles
    await db.execAsync(`
      PRAGMA journal_mode = 'wal';
      CREATE TABLE country_status (
        country_id TEXT PRIMARY KEY NOT NULL,
        status TEXT NOT NULL
      );
      CREATE TABLE trip (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        places TEXT NOT NULL
      );
      CREATE TABLE sync_item (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        dirty INTEGER NOT NULL,
        PRIMARY KEY (kind, id)
      );
      ${trackChanges('country_status', 'place', 'country_id')}
      ${trackChanges('trip', 'trip', 'id')}
    `);
  }

  await db.execAsync(`PRAGMA user_version = ${DB_VERSION}`);
}
