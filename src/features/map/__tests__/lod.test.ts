import { countryHighLoaders } from '@/data/generated/geoIndex';

import { findPlaceIdAt, findVisibleCountryIds } from '../lod';

describe('findPlaceIdAt en la vista mundial', () => {
  it.each([
    ['ESP', [-3.7, 40.4]],
    ['FRA', [6.0, 47.0]], // dentro del bbox de Suiza
    ['LSO', [28.2, -29.5]], // hueco de Sudáfrica
    ['ESP', [356.3, 40.4]], // longitud sin normalizar
  ] as [string, [number, number]][])('%s en %p', (id, point) => {
    expect(findPlaceIdAt(point, 3, [], [])).toBe(id);
  });

  it('no devuelve nada en mitad del océano', () => {
    expect(findPlaceIdAt([-35, 30], 3, [], [])).toBeNull();
  });
});

describe('findVisibleCountryIds', () => {
  it('incluye a los vecinos y no a países cuyo bbox da la vuelta al mundo', () => {
    const ids = findVisibleCountryIds([-10, 36, 4, 44]);
    expect(ids).toEqual(expect.arrayContaining(['ESP', 'PRT', 'FRA', 'AND']));
    expect(ids).not.toContain('RUS');
    expect(ids).not.toContain('USA');
  });

  it.each([[[170, -25, -170, -10]], [[170, -25, 190, -10]]] as [
    [number, number, number, number],
  ][])('cruza el antimeridiano: %p', (bounds) => {
    const ids = findVisibleCountryIds(bounds);
    expect(ids).toEqual(expect.arrayContaining(['FJI', 'TON']));
    expect(ids).not.toContain('ESP');
  });
});

describe('findPlaceIdAt en detalle', () => {
  const detail = ['ESP', 'PRT'];

  it('distingue los dos lados de la frontera', () => {
    expect(findPlaceIdAt([-6.97, 38.88], 7, detail, detail)).toBe('ES-EX'); // Badajoz
    expect(findPlaceIdAt([-7.16, 38.88], 7, detail, detail)).toBe('PT-12'); // Elvas
  });

  it('devuelve el país si sus regiones no se muestran', () => {
    expect(findPlaceIdAt([-6.97, 38.88], 4, detail, [])).toBe('ESP');
  });

  it('acierta en países diminutos cerca del toque, pero no lejos', () => {
    expect(findPlaceIdAt([14.8, 35.7], 3, [], [])).toBe('MLT');
    expect(findPlaceIdAt([-35, 30], 3, [], [])).toBeNull();
  });
});

it('todos los países de baja resolución tienen versión en detalle', () => {
  for (const id of findVisibleCountryIds([-180, -90, 180, 90])) {
    expect(countryHighLoaders[id]).toBeDefined();
  }
});
