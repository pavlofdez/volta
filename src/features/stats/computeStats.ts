import { isCityId } from '@/data/cities';
import catalog from '@/data/generated/catalog.json';
import {
  continentOf,
  CONTINENTS,
  countedCountries,
  type CountingOptions,
  DEFAULT_COUNTING,
} from '@/features/stats/counting';
import type { CountryStatus } from '@/store/countryStatus';
import { countryOfRegion, effectiveStatuses, wasThere } from '@/store/derivedStatus';

export interface Progress {
  id: string;
  label: string;
  done: number;
  total: number;
}

/** "0", "<1", "9"...: que un primer país no salga como 0 %. */
export function percentText(done: number, total: number): string {
  const percent = (done / total) * 100;
  return percent > 0 && percent < 1 ? '<1' : String(Math.round(percent));
}

export interface TravelStats {
  /** Países visitados o vividos, de los que se cuentan (195 si no se ha elegido otra cosa). */
  countries: { done: number; total: number };
  lived: number;
  wantToVisit: number;
  /** Territorios y lugares que no se cuentan como países (Groenlandia, Kosovo, Taiwán...). */
  territories: number;
  /** Ciudades visitadas o vividas. */
  cities: number;
  continents: Progress[];
  /** Países con alguna región visitada, de más a menos regiones. */
  regions: Progress[];
}

export function computeStats(
  statuses: Record<string, CountryStatus>,
  options: CountingOptions = DEFAULT_COUNTING,
): TravelStats {
  const effective = effectiveStatuses(statuses);
  const counted = countedCountries(options.counting);
  const countedIds = new Set(counted.map((c) => c.id));
  const been = (list: { id: string }[]) => list.filter((c) => wasThere(effective[c.id])).length;
  const having = (status: CountryStatus) =>
    counted.filter((c) => effective[c.id] === status).length;

  const regionsDone = new Map<string, number>();
  for (const [id, status] of Object.entries(effective)) {
    const country = countryOfRegion(id);
    if (country && wasThere(status)) regionsDone.set(country, (regionsDone.get(country) ?? 0) + 1);
  }

  return {
    countries: { done: been(counted), total: counted.length },
    lived: having('lived'),
    wantToVisit: having('wantToVisit'),
    territories: been(catalog.countries.filter((c) => !countedIds.has(c.id))),
    cities: Object.entries(statuses).filter(([id, s]) => isCityId(id) && wasThere(s)).length,
    continents: CONTINENTS.map(([id, label]) => {
      const list = counted.filter((c) => continentOf(c.id, options) === id);
      return { id, label, done: been(list), total: list.length };
    }).filter((continent) => continent.total > 0),
    regions: catalog.countries
      .filter((c) => regionsDone.has(c.id))
      .map((c) => ({
        id: c.id,
        label: c.name,
        done: regionsDone.get(c.id) ?? 0,
        total: c.regionCount,
      }))
      .sort((a, b) => b.done - a.done),
  };
}
