// Estados que se deducen de otros: haber estado en una ciudad cuenta como haber estado en su región
// y en su país. No se guardan en la base de datos, así que al desmarcar la ciudad todo vuelve a su
// estado.
import { findCity } from '@/data/cities';
import catalog from '@/data/generated/catalog.json';
import type { CountryStatus } from '@/store/countryStatus';

type Statuses = Record<string, CountryStatus>;

const RANK: Record<CountryStatus, number> = { wantToVisit: 0, visited: 1, lived: 2 };

const countryByRegion = new Map<string, string>(
  Object.entries(catalog.regions as Record<string, { id: string }[]>).flatMap(([country, list]) =>
    list.map((region): [string, string] => [region.id, country]),
  ),
);

/** País al que pertenece una región, o `null` si el id no es de una región. */
export const countryOfRegion = (id: string): string | null => countryByRegion.get(id) ?? null;

/** Lugares que contienen a este: región y país de una ciudad, o país de una región. */
function parentsOf(id: string): string[] {
  const country = countryOfRegion(id);
  if (country) return [country];
  const city = findCity(id);
  if (!city) return [];
  return city.regionId ? [city.regionId, city.countryId] : [city.countryId];
}

/** Haber vivido en un sitio también es haber estado. */
export const wasThere = (status: CountryStatus | undefined): boolean =>
  status === 'visited' || status === 'lived';

/**
 * Estado efectivo de cada lugar: el marcado a mano o el de los lugares que contiene, el que sea
 * mayor (vivido > visitado > quiero ir). Querer ir a un sitio no cambia los que lo contienen.
 */
export function effectiveStatuses(statuses: Statuses): Statuses {
  const result: Statuses = {};
  const raise = (id: string, status: CountryStatus) => {
    const current = result[id];
    if (!current || RANK[status] > RANK[current]) result[id] = status;
  };
  for (const [id, status] of Object.entries(statuses)) {
    raise(id, status);
    if (wasThere(status)) for (const parent of parentsOf(id)) raise(parent, status);
  }
  return result;
}
