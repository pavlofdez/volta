// Estado de viaje de cada país (visitado / quiero ir / he vivido), persistido en SQLite
// (tabla `country_status`, ver src/db/schema.ts).
//
// FASE 3: se sustituyen los datos de prueba de la fase 2 por lectura/escritura real. Se carga
// toda la tabla en memoria al montar el `CountryStatusProvider` (son ~245 países como mucho,
// no compensa una suscripción más fina) y cada escritura se aplica de forma optimista al
// estado en memoria y en paralelo a SQLite.
//
// `useCountryStatuses()` mantiene la misma forma que en la fase 2 (`Record<id país,
// CountryStatus>`) para no tener que tocar los componentes que ya la consumen.
import { useSQLiteContext } from 'expo-sqlite';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type CountryStatus = 'visited' | 'wantToVisit' | 'lived';

export const STATUS_LABELS: Record<CountryStatus, string> = {
  visited: 'Visitado',
  wantToVisit: 'Quiero ir',
  lived: 'He vivido',
};

interface CountryStatusContextValue {
  statuses: Record<string, CountryStatus>;
  setStatus: (countryId: string, status: CountryStatus | null) => void;
  /** Vuelve a leer la base de datos (tras cargar una copia de seguridad). */
  reload: () => Promise<void>;
}

const CountryStatusContext = createContext<CountryStatusContextValue | null>(null);

export function CountryStatusProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [statuses, setStatuses] = useState<Record<string, CountryStatus>>({});

  const load = useCallback(async () => {
    const rows = await db.getAllAsync<{ country_id: string; status: CountryStatus }>(
      'SELECT country_id, status FROM country_status',
    );
    return Object.fromEntries(rows.map((row) => [row.country_id, row.status]));
  }, [db]);
  const reload = useCallback(async () => setStatuses(await load()), [load]);

  useEffect(() => {
    load()
      .then(setStatuses)
      .catch((error: unknown) => {
        console.error('[countryStatus] fallo al cargar los estados guardados', error);
      });
  }, [load]);

  const setStatus = useCallback(
    (countryId: string, status: CountryStatus | null) => {
      // Optimista: refleja el cambio en memoria ya, sin esperar a que confirme SQLite.
      setStatuses((prev) => {
        if (status === null) {
          const next = { ...prev };
          delete next[countryId];
          return next;
        }
        return { ...prev, [countryId]: status };
      });

      const persist =
        status === null
          ? db.runAsync('DELETE FROM country_status WHERE country_id = ?', countryId)
          : db.runAsync(
              `INSERT INTO country_status (country_id, status) VALUES (?, ?)
               ON CONFLICT(country_id) DO UPDATE SET status = excluded.status`,
              countryId,
              status,
            );

      persist.catch((error: unknown) => {
        console.error('[countryStatus] fallo al guardar', countryId, status, error);
      });
    },
    [db],
  );

  const value = useMemo(() => ({ statuses, setStatus, reload }), [statuses, setStatus, reload]);

  return <CountryStatusContext.Provider value={value}>{children}</CountryStatusContext.Provider>;
}

function useCountryStatusContext(): CountryStatusContextValue {
  const context = useContext(CountryStatusContext);
  if (!context) {
    throw new Error('useCountryStatuses/useSetCountryStatus requieren <CountryStatusProvider>');
  }
  return context;
}

export function useCountryStatuses(): Record<string, CountryStatus> {
  return useCountryStatusContext().statuses;
}

export function useSetCountryStatus(): (countryId: string, status: CountryStatus | null) => void {
  return useCountryStatusContext().setStatus;
}

export function useReloadCountryStatuses(): () => Promise<void> {
  return useCountryStatusContext().reload;
}
