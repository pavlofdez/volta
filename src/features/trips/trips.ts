// Viajes: qué países tocan, cómo cuentan en el mapa y sus estadísticas.
import { findCity } from '@/data/cities';
import { findPlace } from '@/data/places';
import { computeStats } from '@/features/stats/computeStats';
import type { CountingOptions } from '@/features/stats/counting';
import { daysInclusive, monthOf, yearOf } from '@/lib/dates';
import type { CountryStatus } from '@/store/countryStatus';
import { countryOfRegion, wasThere } from '@/store/derivedStatus';

export interface Trip {
  id: string;
  /** Vacío si no se le ha puesto nombre: ver `tripTitle`. */
  name: string;
  startDate: string;
  endDate: string;
  /** Países, regiones y ciudades, en el orden en que se añadieron. */
  places: string[];
}

export const hasStarted = (trip: Trip, today: string): boolean => trip.startDate <= today;

/** Países de un viaje, también los de sus regiones y ciudades. */
export const countriesOfTrip = (trip: Trip): string[] => [
  ...new Set(trip.places.map((id) => findCity(id)?.countryId ?? countryOfRegion(id) ?? id)),
];

export function tripTitle(trip: Trip): string {
  if (trip.name) return trip.name;
  const names = countriesOfTrip(trip).map((id) => findPlace(id)?.name ?? id);
  if (names.length === 0) return 'Viaje';
  if (names.length === 1) return names[0];
  if (names.length === 2) return names.join(' y ');
  return `${names[0]}, ${names[1]} y ${names.length - 2} más`;
}

/**
 * Suma a los lugares marcados los de los viajes ya empezados, que cuentan como visitados. No se
 * guardan: al borrar un viaje, sus lugares vuelven a como estaban.
 */
export function withTrips(
  statuses: Record<string, CountryStatus>,
  trips: Trip[],
  today: string,
): Record<string, CountryStatus> {
  const result = { ...statuses };
  for (const trip of trips) {
    if (!hasStarted(trip, today)) continue;
    for (const id of trip.places) if (!wasThere(result[id])) result[id] = 'visited';
  }
  return result;
}

/** Días de un viaje hasta hoy (0 si no ha empezado). */
export const daysSoFar = (trip: Trip, today: string): number =>
  hasStarted(trip, today)
    ? daysInclusive(trip.startDate, trip.endDate < today ? trip.endDate : today)
    : 0;

export interface TripStats {
  trips: number;
  days: number;
  continents: number;
  countries: { done: number; total: number };
  cities: number;
}

/** Solo cuentan los viajes empezados. */
export function computeTripStats(
  trips: Trip[],
  today: string,
  options?: CountingOptions,
): TripStats {
  const stats = computeStats(withTrips({}, trips, today), options);
  return {
    trips: trips.filter((trip) => hasStarted(trip, today)).length,
    days: trips.reduce((sum, trip) => sum + daysSoFar(trip, today), 0),
    continents: stats.continents.filter((c) => c.done > 0).length,
    countries: stats.countries,
    cities: stats.cities,
  };
}

/** Un viaje pertenece al año en que empieza. */
export const tripYear = (trip: Trip): number => yearOf(trip.startDate);

/** Viajes de cada año, del primero al último, sin saltarse los años en blanco. */
export function tripsPerYear(trips: Trip[]): { year: number; count: number }[] {
  if (trips.length === 0) return [];
  const years = trips.map(tripYear);
  const first = Math.min(...years);
  return Array.from({ length: Math.max(...years) - first + 1 }, (_, i) => ({
    year: first + i,
    count: years.filter((year) => year === first + i).length,
  }));
}

/** Viajes que empiezan en cada mes, de enero a diciembre. */
export function tripsPerMonth(trips: Trip[]): number[] {
  const counts = Array<number>(12).fill(0);
  for (const trip of trips) counts[monthOf(trip.startDate)]++;
  return counts;
}

export interface TripSection {
  title: string;
  data: Trip[];
}

/** En curso, próximos (el más cercano primero) y pasados por año (el más reciente primero). */
export function tripSections(trips: Trip[], today: string): TripSection[] {
  const recentFirst = [...trips].sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  const sections: TripSection[] = [
    {
      title: 'En curso',
      data: recentFirst.filter((t) => hasStarted(t, today) && t.endDate >= today),
    },
    { title: 'Próximos', data: recentFirst.filter((t) => !hasStarted(t, today)).reverse() },
  ];
  for (const trip of recentFirst.filter((t) => t.endDate < today)) {
    const title = String(tripYear(trip));
    const last = sections[sections.length - 1];
    if (last.title === title) last.data.push(trip);
    else sections.push({ title, data: [trip] });
  }
  return sections.filter((section) => section.data.length > 0);
}

/** Países visitados en los viajes con la fecha de la primera vez, del más reciente al más antiguo. */
export function firstVisits(trips: Trip[], today: string): { countryId: string; date: string }[] {
  const first = new Map<string, string>();
  for (const trip of trips.filter((t) => hasStarted(t, today))) {
    for (const id of countriesOfTrip(trip)) {
      const date = first.get(id);
      if (!date || trip.startDate < date) first.set(id, trip.startDate);
    }
  }
  return [...first]
    .map(([countryId, date]) => ({ countryId, date }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
