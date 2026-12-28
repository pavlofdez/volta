// Nivel de detalle (LOD) y hit-test del mapa. Por debajo de ZOOM_DETAIL_THRESHOLD basta la capa
// mundial en baja resolución; por encima, los países visibles se cargan en alta resolución.
import type { LngLat, LngLatBounds } from '@maplibre/maplibre-react-native';
import type { Feature } from 'geojson';

import { isCityId } from '@/data/cities';
import catalog from '@/data/generated/catalog.json';
import { countryHighLoaders, loadCountriesLow, regionLoaders } from '@/data/generated/geoIndex';
import {
  type BBox,
  bboxesIntersect,
  polygonBBoxes,
  type Shape,
  shapeContains,
} from '@/lib/geo/polygon';
import { countryOfRegion } from '@/store/derivedStatus';

export const ZOOM_DETAIL_THRESHOLD = 4;
// Las regiones de todos los países visibles pesan demasiado antes de este zoom (4,6 MB en Europa).
export const ZOOM_REGIONS_THRESHOLD = 5;

// Margen alrededor de la pantalla (fracción de su tamaño) que también se carga en detalle.
const VIEWPORT_PADDING = 0.15;
// Radio en px para acertar en países diminutos (Malta, islas...) sin tocarlos exactamente.
const TINY_COUNTRY_RADIUS = 14;
const TILE_SIZE = 512;

let bboxCache: { id: string; boxes: BBox[] }[] | null = null;
const countryBBoxes = () =>
  (bboxCache ??= loadCountriesLow().features.map((f) => ({
    id: String(f.id),
    boxes: polygonBBoxes(f.geometry),
  })));

const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

const findIn = (features: Feature<Shape>[], point: LngLat): string | null => {
  const hit = features.find((f) => shapeContains(f.geometry, point));
  return hit?.id != null ? String(hit.id) : null;
};

/** Países con algún polígono dentro de la pantalla (con margen). */
export function findVisibleCountryIds([west, south, east, north]: LngLatBounds): string[] {
  // Si la pantalla cruza el antimeridiano, `east` puede llegar ya normalizado (< west)
  const right = east < west ? east + 360 : east;
  const padX = (right - west) * VIEWPORT_PADDING;
  const padY = (north - south) * VIEWPORT_PADDING;
  const views = [-360, 0, 360].map((shift): BBox => [
    west - padX + shift,
    south - padY,
    right + padX + shift,
    north + padY,
  ]);
  return countryBBoxes()
    .filter(({ boxes }) => boxes.some((box) => views.some((view) => bboxesIntersect(box, view))))
    .map(({ id }) => id);
}

function findTinyCountryNear([lng, lat]: LngLat, zoom: number): string | null {
  const maxDegrees = (TINY_COUNTRY_RADIUS * 360) / (TILE_SIZE * 2 ** zoom);
  let best: string | null = null;
  let bestDistance = maxDegrees;
  for (const country of catalog.countries) {
    const dx = (country.label[0] - lng) * Math.cos((lat * Math.PI) / 180);
    const distance = Math.hypot(dx, country.label[1] - lat);
    if (distance < bestDistance) {
      best = country.id;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Lugar bajo el dedo: la región si se están mostrando, y si no el país. Se calcula aquí en vez de
 * con el `onPress` de las fuentes porque MapLibre busca en un cuadrado de 44 px y da prioridad a la
 * capa superior: cerca de una frontera devolvía la vecina.
 */
export function findPlaceIdAt(
  point: LngLat,
  zoom: number,
  detailIds: string[],
  regionIds: string[],
): string | null {
  const p: LngLat = [wrapLng(point[0]), point[1]];
  const detail = findIn(
    detailIds.map((id) => countryHighLoaders[id]()),
    p,
  );
  if (detail) {
    return (regionIds.includes(detail) && findIn(regionLoaders[detail]().features, p)) || detail;
  }
  const detailSet = new Set(detailIds);
  const low = loadCountriesLow().features.filter((f) => !detailSet.has(String(f.id)));
  return findIn(low, p) ?? findTinyCountryNear(p, zoom);
}

/** Geometría de un país o región (las ciudades son puntos y no tienen), con el mismo detalle con el que se está dibujando. */
export function placeFeature(id: string, zoom: number): Feature<Shape> | undefined {
  if (isCityId(id)) return undefined;
  const country = countryOfRegion(id);
  if (country) return regionLoaders[country]().features.find((f) => f.id === id);
  return zoom >= ZOOM_DETAIL_THRESHOLD
    ? countryHighLoaders[id]()
    : loadCountriesLow().features.find((f) => f.id === id);
}

export const hasRegions = (countryId: string): boolean => countryId in regionLoaders;
