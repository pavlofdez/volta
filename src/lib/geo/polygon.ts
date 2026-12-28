import type { MultiPolygon, Polygon, Position } from 'geojson';

export type Shape = Polygon | MultiPolygon;
export type BBox = [west: number, south: number, east: number, north: number];

const polygonsOf = (shape: Shape): Position[][][] =>
  shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;

/** Ray casting: cuenta cuántas veces cruza el anillo una semirrecta horizontal. */
function ringContains(ring: Position[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** ¿Está el punto dentro de la geometría? Tiene en cuenta los huecos (Lesoto en Sudáfrica). */
export function shapeContains(shape: Shape, [x, y]: Position): boolean {
  return polygonsOf(shape).some(
    ([outer, ...holes]) =>
      ringContains(outer, x, y) && !holes.some((hole) => ringContains(hole, x, y)),
  );
}

/** Un bbox por polígono: el bbox global de Rusia o Estados Unidos da la vuelta al mundo. */
export function polygonBBoxes(shape: Shape): BBox[] {
  return polygonsOf(shape).map(([outer]) => {
    const box: BBox = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of outer) {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    return box;
  });
}

export const bboxesIntersect = (a: BBox, b: BBox): boolean =>
  a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
