// Mapa del mundo en pequeño como trazados SVG (proyección de Mercator, como el mapa grande).
import type { Position } from 'geojson';

import { loadCountriesLow } from '@/data/generated/geoIndex';
import type { CountryStatus } from '@/store/countryStatus';

const WIDTH = 1000;
const MAX_LAT = 83.7;
const MIN_LAT = -56;
// En unidades del dibujo: más detalle no se aprecia y solo lo hace más lento
const MIN_STEP = 0.8;

const RADIUS = WIDTH / (2 * Math.PI);
const mercatorY = (lat: number) => RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const TOP = mercatorY(MAX_LAT);

export const MINI_MAP = { width: WIDTH, height: Math.round(TOP - mercatorY(MIN_LAT)) };

const project = ([lng, lat]: Position): [number, number] => [
  ((lng + 180) / 360) * WIDTH,
  TOP - mercatorY(lat),
];

function ringPath(ring: Position[]): string {
  let [lastX, lastY] = project(ring[0]);
  let path = `M${lastX.toFixed(1)} ${lastY.toFixed(1)}`;
  for (const position of ring) {
    const [x, y] = project(position);
    if (Math.hypot(x - lastX, y - lastY) < MIN_STEP) continue;
    path += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    [lastX, lastY] = [x, y];
  }
  return `${path}Z`;
}

let cache: Map<string, string> | null = null;

/** Trazado de cada país. La Antártida se omite: en Mercator ocuparía media pantalla. */
export function countryPaths(): Map<string, string> {
  return (cache ??= new Map(
    loadCountriesLow()
      .features.filter((f) => f.id !== 'ATA')
      .map((f) => {
        const { geometry } = f;
        const polygons =
          geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        return [String(f.id), polygons.map((polygon) => polygon.map(ringPath).join('')).join('')];
      }),
  ));
}

/** Un solo trazado por estado, para no dibujar 245 elementos. */
export function pathsByStatus(
  statuses: Record<string, CountryStatus>,
): Partial<Record<CountryStatus | 'none', string>> {
  const result: Partial<Record<CountryStatus | 'none', string>> = {};
  for (const [id, path] of countryPaths()) {
    const key = statuses[id] ?? 'none';
    result[key] = (result[key] ?? '') + path;
  }
  return result;
}
