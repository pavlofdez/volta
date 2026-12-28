// Nombres y búsqueda de países y regiones a partir del catálogo generado.
import { citiesByPriority, type City, findCity } from '@/data/cities';
import catalog from '@/data/generated/catalog.json';

export interface Place {
  id: string;
  name: string;
  /** Dónde está: «España» en una región, «Cataluña, España» en una ciudad. */
  detail: string | null;
  /** Bandera como emoji; `null` en regiones y en los pocos lugares sin código ISO. */
  flag: string | null;
}

interface IndexedPlace extends Place {
  nameKey: string;
  altKey: string;
}

/** Sin mayúsculas ni acentos: "Perú" y "peru" son lo mismo al buscar. */
export const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** "ES" -> 🇪🇸: cada letra tiene su «indicador regional» en Unicode. */
const flagEmoji = (iso2: string | null): string | null =>
  iso2 && String.fromCodePoint(...[...iso2].map((c) => c.charCodeAt(0) + 0x1f1a5));

// Casi todos los nombres son ASCII y quitar acentos es lento con miles de ciudades
const cityKey = (name: string) =>
  /^[\x20-\x7e]*$/.test(name) ? name.toLowerCase() : normalize(name);

const byName = (a: IndexedPlace, b: IndexedPlace) =>
  a.nameKey < b.nameKey ? -1 : a.nameKey > b.nameKey ? 1 : 0;

const regionsByCountry = catalog.regions as Record<string, { id: string; name: string | null }[]>;

export const COUNTRIES: readonly Place[] = catalog.countries
  .map((c): IndexedPlace => ({
    id: c.id,
    name: c.name,
    detail: null,
    flag: flagEmoji(c.iso2),
    nameKey: normalize(c.name),
    altKey: normalize(c.nameEn),
  }))
  .sort(byName);

// Natural Earth trae unas pocas regiones sin nombre: no se pueden listar ni buscar
export const REGIONS: readonly Place[] = catalog.countries
  .flatMap((c) =>
    (regionsByCountry[c.id] ?? []).flatMap((r): IndexedPlace[] =>
      r.name
        ? [
            {
              id: r.id,
              name: r.name,
              detail: c.name,
              flag: null,
              nameKey: normalize(r.name),
              altKey: normalize(c.name),
            },
          ]
        : [],
    ),
  )
  .sort(byName);

const MAX_CITIES = 50;
const MIN_CITY_QUERY = 2;

let cityKeys: { city: City; keys: string[] }[] | null = null;

/** Ciudades que coinciden, de más a menos importante. */
function searchCities(q: string): { place: Place; score: number }[] {
  if (q.length < MIN_CITY_QUERY) return [];
  cityKeys ??= citiesByPriority().map((city) => ({
    city,
    keys: [city.name, city.altName ?? ''].map(cityKey),
  }));
  const starting: City[] = [];
  const containing: City[] = [];
  for (const { city, keys } of cityKeys) {
    if (keys.some((key) => key.startsWith(q))) starting.push(city);
    else if (keys.some((key) => key.includes(q))) containing.push(city);
    if (starting.length === MAX_CITIES) break;
  }
  return [
    ...starting.map((city) => ({ place: cityPlace(city), score: 2 })),
    ...containing
      .slice(0, MAX_CITIES - starting.length)
      .map((city) => ({ place: cityPlace(city), score: 5 })),
  ];
}

/**
 * Países, regiones y ciudades que coinciden. Primero los que empiezan por el texto. Escribir el nombre
 * completo de un país incluye también todas sus regiones.
 */
export function searchPlaces(query: string): Place[] {
  const q = normalize(query);
  if (!q) return [...COUNTRIES];
  const score = (place: Place, isRegion: boolean): number => {
    const { nameKey, altKey } = place as IndexedPlace;
    const base = isRegion ? 1 : 0;
    if (nameKey.startsWith(q) || (!isRegion && altKey.startsWith(q))) return base;
    if (nameKey.includes(q) || (!isRegion && altKey.includes(q))) return 3 + base;
    if (isRegion && altKey === q) return 6;
    return -1;
  };
  return [
    ...COUNTRIES.map((place) => ({ place, score: score(place, false) })),
    ...REGIONS.map((place) => ({ place, score: score(place, true) })),
    ...searchCities(q),
  ]
    .filter((r) => r.score >= 0)
    .sort((a, b) => a.score - b.score)
    .map((r) => r.place);
}

/**
 * Filtra una lista por nombre, también por el local de las ciudades y por su región. Primero los que
 * empiezan por el texto; dentro de cada grupo se respeta el orden de la lista.
 */
export function filterPlaces(places: Place[], query: string): Place[] {
  const q = normalize(query);
  if (!q) return places;
  const groups: Place[][] = [[], [], []];
  for (const place of places) {
    const keys = [place.name, findCity(place.id)?.altName ?? ''].map(cityKey);
    if (keys.some((key) => key.startsWith(q))) groups[0].push(place);
    else if (keys.some((key) => key.includes(q))) groups[1].push(place);
    else if (place.detail && cityKey(place.detail).includes(q)) groups[2].push(place);
  }
  return groups.flat();
}

const placeById = new Map([...COUNTRIES, ...REGIONS].map((p) => [p.id, p]));

export function cityPlace(city: City): Place {
  const parents = [city.regionId, city.countryId].map((id) => id && placeById.get(id)?.name);
  return {
    id: city.id,
    name: city.name,
    detail: parents.filter(Boolean).join(', '),
    flag: null,
  };
}

export function findPlace(id: string): Place | undefined {
  const city = findCity(id);
  return city ? cityPlace(city) : placeById.get(id);
}

/** Regiones de un país por orden alfabético (vacío si no tiene o si el id es de una región). */
export function regionsOf(countryId: string): Place[] {
  const ids = new Set(regionsByCountry[countryId]?.map((r) => r.id));
  return ids.size > 0 ? REGIONS.filter((r) => ids.has(r.id)) : [];
}
