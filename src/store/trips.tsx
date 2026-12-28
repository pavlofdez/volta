// Viajes guardados en SQLite (tabla `trip`, ver src/db/schema.ts) y cargados en memoria.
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

import { type Trip, withTrips } from '@/features/trips/trips';
import { todayIso } from '@/lib/dates';
import { type CountryStatus, useCountryStatuses } from '@/store/countryStatus';

interface TripRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  places: string;
}

interface TripsContextValue {
  trips: Trip[];
  /** Crea el viaje o sustituye el que tenga el mismo id. Falla si no se ha podido guardar. */
  saveTrip: (trip: Trip) => Promise<void>;
  deleteTrip: (id: string) => Promise<void>;
  /** Vuelve a leer la base de datos (tras cargar una copia de seguridad). */
  reloadTrips: () => Promise<void>;
}

const TripsContext = createContext<TripsContextValue | null>(null);

export const newTripId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function TripsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [trips, setTrips] = useState<Trip[]>([]);

  const load = useCallback(async (): Promise<Trip[]> => {
    const rows = await db.getAllAsync<TripRow>(
      'SELECT id, name, start_date, end_date, places FROM trip',
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      startDate: row.start_date,
      endDate: row.end_date,
      places: JSON.parse(row.places) as string[],
    }));
  }, [db]);
  const reloadTrips = useCallback(async () => setTrips(await load()), [load]);

  useEffect(() => {
    load()
      .then(setTrips)
      .catch((error: unknown) => console.error('[trips] fallo al cargar los viajes', error));
  }, [load]);

  const saveTrip = useCallback(
    async (trip: Trip) => {
      await db.runAsync(
        `INSERT INTO trip (id, name, start_date, end_date, places) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, start_date = excluded.start_date,
           end_date = excluded.end_date, places = excluded.places`,
        trip.id,
        trip.name,
        trip.startDate,
        trip.endDate,
        JSON.stringify(trip.places),
      );
      setTrips((prev) => [...prev.filter((t) => t.id !== trip.id), trip]);
    },
    [db],
  );

  const deleteTrip = useCallback(
    async (id: string) => {
      await db.runAsync('DELETE FROM trip WHERE id = ?', id);
      setTrips((prev) => prev.filter((t) => t.id !== id));
    },
    [db],
  );

  const value = useMemo(
    () => ({ trips, saveTrip, deleteTrip, reloadTrips }),
    [trips, saveTrip, deleteTrip, reloadTrips],
  );
  return <TripsContext.Provider value={value}>{children}</TripsContext.Provider>;
}

export function useTrips(): TripsContextValue {
  const context = useContext(TripsContext);
  if (!context) throw new Error('useTrips requiere <TripsProvider>');
  return context;
}

/** Lugares marcados a mano más los de los viajes ya empezados. */
export function useTravelStatuses(): Record<string, CountryStatus> {
  const statuses = useCountryStatuses();
  const { trips } = useTrips();
  const today = todayIso();
  return useMemo(() => withTrips(statuses, trips, today), [statuses, trips, today]);
}
