// Qué ciudades se dibujan en cada momento. Con 32.000 no caben todas: se divide el mapa en celdas
// y se ve la más importante de cada una. Las celdas son fijas (no dependen de dónde esté la
// pantalla), así las ciudades no aparecen y desaparecen al mover el mapa.
import type { LngLat, LngLatBounds } from '@maplibre/maplibre-react-native';

import { citiesByPriority, type City, findCity } from '@/data/cities';

const TILE_SIZE = 512;
const CELL_PX = 44;
const PADDING = 0.15;
const TAP_RADIUS_PX = 24;

const RAD = Math.PI / 180;
/** Posición en el mapa Mercator, de 0 a 1 en cada eje. */
const project = ([lng, lat]: LngLat): [number, number] => [
  (lng + 180) / 360,
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI),
];

let gridCache: { zoom: number; cities: City[] } | null = null;

/** La ciudad más importante de cada celda para un zoom entero. */
function citiesForZoom(zoom: number): City[] {
  if (gridCache?.zoom === zoom) return gridCache.cities;
  const cells = (TILE_SIZE * 2 ** zoom) / CELL_PX;
  const taken = new Set<number>();
  const cities = citiesByPriority().filter(({ point }) => {
    const [x, y] = project(point);
    const cell = Math.floor(y * cells) * Math.ceil(cells) + Math.floor(x * cells);
    if (taken.has(cell)) return false;
    taken.add(cell);
    return true;
  });
  gridCache = { zoom, cities };
  return cities;
}

/** Ciudades que se ven en pantalla, más las marcadas (que se ven siempre). */
export function visibleCities(
  [west, south, east, north]: LngLatBounds,
  zoom: number,
  markedIds: string[],
): City[] {
  const right = east < west ? east + 360 : east;
  const padX = (right - west) * PADDING;
  const padY = (north - south) * PADDING;
  const inView = ({ point: [lng, lat] }: City) =>
    lat >= south - padY &&
    lat <= north + padY &&
    [-360, 0, 360].some((shift) => lng + shift >= west - padX && lng + shift <= right + padX);

  const marked = markedIds.flatMap((id) => findCity(id) ?? []);
  const result = new Set([...marked, ...citiesForZoom(Math.floor(zoom)).filter(inView)]);
  return [...result];
}

/** Ciudad dibujada más cercana al dedo, si hay alguna a su alcance. */
export function findCityNear(cities: City[], point: LngLat, zoom: number): City | null {
  const maxDistance = TAP_RADIUS_PX / (TILE_SIZE * 2 ** zoom);
  const [x, y] = project(point);
  let best: City | null = null;
  let bestDistance = maxDistance;
  for (const city of cities) {
    const [cx, cy] = project(city.point);
    const dx = Math.abs(cx - x) % 1;
    const distance = Math.hypot(Math.min(dx, 1 - dx), cy - y);
    if (distance < bestDistance) [best, bestDistance] = [city, distance];
  }
  return best;
}
