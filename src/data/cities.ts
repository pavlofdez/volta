// Ciudades (GeoNames, ver scripts/data/build-cities.mjs). Son ~32.000, así que se cargan solo
// cuando hacen falta: al ver el mapa de ciudades, buscar, abrir la ficha de un país...
import type { LngLat } from '@maplibre/maplibre-react-native';

export interface City {
  id: string;
  name: string;
  /** Otro nombre con el que se puede buscar (normalmente, el local). */
  altName: string | null;
  countryId: string;
  regionId: string | null;
  point: LngLat;
  population: number;
  /** Para elegir cuáles se ven primero en el mapa: la población, con ventaja para las capitales. */
  priority: number;
}

type CityRow = [
  id: number,
  name: string,
  altName: string | 0,
  regionId: string | 0,
  lng: number,
  lat: number,
  population: number,
  isCapital: 0 | 1,
];

const ID_PREFIX = 'city-';
const CAPITAL_BONUS = 5;

export const isCityId = (id: string): boolean => id.startsWith(ID_PREFIX);

interface CityIndex {
  byId: Map<string, City>;
  /** Por país, de más a menos poblada (la capital primero). */
  byCountry: Map<string, City[]>;
  byPriority: City[];
}

let index: CityIndex | null = null;

function cityIndex(): CityIndex {
  if (index) return index;
  const data = require('./generated/cities.json') as unknown as Record<string, CityRow[]>;
  const byCountry = new Map(
    Object.entries(data).map(([countryId, rows]): [string, City[]] => [
      countryId,
      rows.map(([id, name, altName, regionId, lng, lat, population, isCapital]) => ({
        id: `${ID_PREFIX}${id}`,
        name,
        altName: altName || null,
        countryId,
        regionId: regionId || null,
        point: [lng, lat],
        population,
        priority: population * (isCapital ? CAPITAL_BONUS : 1),
      })),
    ]),
  );
  const all = [...byCountry.values()].flat();
  index = {
    byCountry,
    byId: new Map(all.map((city) => [city.id, city])),
    byPriority: all.sort((a, b) => b.priority - a.priority),
  };
  return index;
}

export const findCity = (id: string): City | undefined =>
  isCityId(id) ? cityIndex().byId.get(id) : undefined;

export const citiesOfCountry = (countryId: string): City[] =>
  cityIndex().byCountry.get(countryId) ?? [];

export const citiesOfRegion = (regionId: string, countryId: string): City[] =>
  citiesOfCountry(countryId).filter((city) => city.regionId === regionId);

/** Todas, de más a menos importante. */
export const citiesByPriority = (): readonly City[] => cityIndex().byPriority;
