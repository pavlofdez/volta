// Diseño propio de los sellos: la silueta del país dentro de un marco. La forma y el color salen
// del código del país, así que cada uno tiene siempre el mismo.
import type { Position } from 'geojson';

import { citiesOfCountry } from '@/data/cities';
import { countryHighLoaders, loadCountriesLow } from '@/data/generated/geoIndex';
import { findPlace } from '@/data/places';

export const STAMP_SIZE = 200;
/** Papel del pasaporte: el mismo en todos los temas. */
export const STAMP_PAPER = '#efe6d6';
const CENTER = STAMP_SIZE / 2;
const SILHOUETTE_Y = 90;
const SILHOUETTE_RADIUS = 42;
// Con menos vértices, la versión del mapa mundial no se parece al país
const MIN_POINTS = 60;

// Las islas grandes también van en la silueta (Java, la isla Norte...), salvo Alaska: deforma el país
const BIG_PART = 0.3;
const MAINLAND_ONLY = new Set(['USA']);
const MIN_STEP = 0.4;

const COLORS = ['#1f5f99', '#a3323a', '#2c7a4b', '#6a3d99', '#b0561a', '#1c7480', '#8a2f6b'];
const TEXT_ARC = 170;
const MAX_FONT = 13;
const CHAR_WIDTH = 0.72;

type Point = [number, number];
const toPath = (points: Point[]) =>
  `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

/** Quita los puntos tan juntos que no se distinguen. */
function thin(points: Point[]): Point[] {
  let [lastX, lastY] = points[0];
  return points.filter(([x, y], i) => {
    if (i > 0 && Math.hypot(x - lastX, y - lastY) < MIN_STEP) return false;
    [lastX, lastY] = [x, y];
    return true;
  });
}

const polar = (radius: (angle: number) => number, steps: number, offset = 0): Point[] =>
  Array.from({ length: steps }, (_, i) => {
    const angle = offset + (i / steps) * 2 * Math.PI;
    const r = radius(angle);
    return [CENTER + r * Math.cos(angle), CENTER + r * Math.sin(angle)];
  });

const FRAMES = [
  toPath(polar(() => 95, 72)),
  toPath(polar((a) => 92 + 4 * Math.cos(a * 18), 216)),
  toPath(polar(() => 98, 8, Math.PI / 8)),
  toPath(polar((a) => 92 + 3 * Math.cos(a * 40), 400)),
  toPath(polar(() => 98, 12)),
];

function hash(text: string): number {
  let value = 7;
  for (const c of text) value = (value * 31 + c.charCodeAt(0)) >>> 0;
  return value;
}

type Box = [minX: number, minY: number, maxX: number, maxY: number];
const boxOf = (points: Position[]): Box => [
  Math.min(...points.map((p) => p[0])),
  Math.min(...points.map((p) => p[1])),
  Math.max(...points.map((p) => p[0])),
  Math.max(...points.map((p) => p[1])),
];
const areaOf = ([x1, y1, x2, y2]: Box) => (x2 - x1) * (y2 - y1);

function polygonsOf(countryId: string): Position[][][] {
  const low = loadCountriesLow().features.find((f) => f.id === countryId)?.geometry;
  const lists = (g: typeof low) =>
    !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const polygons = lists(low);
  const points = polygons.reduce((n, [ring]) => n + ring.length, 0);
  return points < MIN_POINTS && countryHighLoaders[countryId]
    ? lists(countryHighLoaders[countryId]().geometry)
    : polygons;
}

/** Silueta centrada. Se dejan fuera los territorios lejanos (Canarias, Alaska, la Guayana...). */
function silhouette(countryId: string): string {
  const parts = polygonsOf(countryId)
    .map((rings) => ({ rings, box: boxOf(rings[0]) }))
    .sort((a, b) => areaOf(b.box) - areaOf(a.box));
  if (parts.length === 0) return '';
  const [x1, y1, x2, y2] = parts[0].box;
  const marginX = (x2 - x1) * 0.35;
  const marginY = (y2 - y1) * 0.35;
  const isBig = (box: Box) =>
    !MAINLAND_ONLY.has(countryId) && areaOf(box) >= areaOf(parts[0].box) * BIG_PART;
  const near = parts.filter(
    ({ box }) =>
      isBig(box) ||
      (box[0] >= x1 - marginX &&
        box[2] <= x2 + marginX &&
        box[1] >= y1 - marginY &&
        box[3] <= y2 + marginY),
  );
  const box = boxOf(
    near.flatMap(({ box: [a, b, c, d] }) => [
      [a, b],
      [c, d],
    ]),
  );
  const midX = (box[0] + box[2]) / 2;
  const midY = (box[1] + box[3]) / 2;
  const stretch = Math.cos((midY * Math.PI) / 180);
  const scale =
    SILHOUETTE_RADIUS / (Math.hypot((box[2] - box[0]) * stretch, box[3] - box[1]) / 2 || 1);
  return near
    .flatMap(({ rings }) => rings)
    .map((ring) =>
      toPath(
        thin(
          ring.map(([x, y]) => [
            CENTER + (x - midX) * stretch * scale,
            SILHOUETTE_Y - (y - midY) * scale,
          ]),
        ),
      ),
    )
    .join('');
}

const label = (text: string) => ({
  text,
  fontSize: Math.min(MAX_FONT, TEXT_ARC / (text.length * CHAR_WIDTH)),
});

export interface StampDesign {
  color: string;
  frame: string;
  silhouette: string;
  /** Nombre del país, en el arco de arriba. */
  top: { text: string; fontSize: number };
  /** Capital, en el de abajo. */
  bottom: { text: string; fontSize: number } | null;
}

const cache = new Map<string, StampDesign>();

export function stampDesign(countryId: string): StampDesign {
  const cached = cache.get(countryId);
  if (cached) return cached;
  const seed = hash(countryId);
  const capital = citiesOfCountry(countryId)[0]?.name;
  const design: StampDesign = {
    color: COLORS[seed % COLORS.length],
    frame: FRAMES[Math.floor(seed / COLORS.length) % FRAMES.length],
    silhouette: silhouette(countryId),
    top: label((findPlace(countryId)?.name ?? countryId).toUpperCase()),
    bottom: capital ? label(capital.toUpperCase()) : null,
  };
  cache.set(countryId, design);
  return design;
}

/** Inclinación de un sello «puesto a mano», de -12 a 12 grados. */
export const stampTilt = (countryId: string): number => (hash(`${countryId}*`) % 25) - 12;
