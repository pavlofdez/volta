/**
 * @jest-environment node
 */
// Tests de integridad de los datos generados por `npm run data:build`.
// Si fallan después de regenerar los datos, revisa scripts/data/config.mjs.
import fs from 'node:fs';
import path from 'node:path';

import catalog from '../generated/catalog.json';
import { countryHighLoaders, loadCountriesLow, regionLoaders } from '../generated/geoIndex';

const GEO_DIR = path.resolve(__dirname, '../../../assets/geo');
const MB = 1024 * 1024;

type BBox = [number, number, number, number];

const isValidBBox = ([minX, minY, maxX, maxY]: number[]) =>
  minX >= -180 && maxX <= 180 && minY >= -90 && maxY <= 90 && minX <= maxX && minY <= maxY;

const containsBBox = (outer: number[], inner: number[]) =>
  inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];

describe('catálogo de países', () => {
  const ids = catalog.countries.map((c) => c.id);

  it('tiene entre 230 y 260 países con IDs únicos', () => {
    expect(ids.length).toBeGreaterThan(230);
    expect(ids.length).toBeLessThan(260);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('cada país tiene nombre, continente válido, bbox y punto de etiqueta', () => {
    const continents = new Set([
      'africa',
      'antarctica',
      'asia',
      'europe',
      'north-america',
      'oceania',
      'south-america',
    ]);
    for (const c of catalog.countries) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(continents.has(c.continent)).toBe(true);
      expect(isValidBBox(c.bbox)).toBe(true);
      expect(containsBBox(c.bbox, c.focusBBox)).toBe(true);
      expect(c.label).toHaveLength(2);
    }
  });

  it('el soberano de cada territorio existe en el catálogo', () => {
    const idSet = new Set(ids);
    for (const c of catalog.countries) expect(idSet.has(c.sovereignId)).toBe(true);
  });

  it('usa códigos ISO conocidos para algunos países de referencia', () => {
    for (const id of ['ESP', 'POL', 'FRA', 'NOR', 'USA', 'GBR', 'AND', 'MLT', 'SGP']) {
      expect(ids).toContain(id);
    }
  });

  it('Francia se encuadra sin sus territorios de ultramar', () => {
    const fra = catalog.countries.find((c) => c.id === 'FRA')!;
    expect(fra.focusBBox[0]).toBeGreaterThan(-6); // no llega a la Guayana (-54º)
  });
});

describe('regiones', () => {
  const countryIds = new Set(catalog.countries.map((c) => c.id));
  const regions = catalog.regions as Record<string, { id: string; name: string; bbox: number[] }[]>;

  it('cada país con regiones existe y tiene al menos 2 regiones', () => {
    for (const [countryId, list] of Object.entries(regions)) {
      expect(countryIds.has(countryId)).toBe(true);
      expect(list.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('los IDs de región son únicos en todo el catálogo', () => {
    const all = Object.values(regions)
      .flat()
      .map((r) => r.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it('España tiene sus 17 comunidades y 2 ciudades autónomas', () => {
    const esp = regions.ESP.map((r) => r.id);
    expect(esp).toHaveLength(19);
    expect(esp).toEqual(expect.arrayContaining(['ES-VC', 'ES-CN', 'ES-CE', 'ES-ML', 'ES-IB']));
  });

  it('Polonia tiene 16 voivodatos (incluido Mazowieckie)', () => {
    expect(regions.POL).toHaveLength(16);
    expect(regions.POL.map((r) => r.id)).toContain('PL-MZ');
  });

  it('Reino Unido se divide en sus 4 naciones', () => {
    expect(regions.GBR.map((r) => r.id).sort()).toEqual(['GB-ENG', 'GB-NIR', 'GB-SCT', 'GB-WLS']);
  });

  it('el bbox de cada región es válido', () => {
    for (const r of Object.values(regions).flat()) expect(isValidBBox(r.bbox as BBox)).toBe(true);
  });

  it('regionCount del país coincide con sus regiones', () => {
    for (const c of catalog.countries) expect(c.regionCount).toBe(regions[c.id]?.length ?? 0);
  });
});

describe('geometrías', () => {
  const isShape = (g: { type: string; coordinates: unknown[] }) =>
    (g.type === 'Polygon' || g.type === 'MultiPolygon') && g.coordinates.length > 0;

  it('la capa de baja resolución tiene un feature por país', () => {
    const low = loadCountriesLow();
    expect(low.features.map((f) => f.id).sort()).toEqual(catalog.countries.map((c) => c.id).sort());
    for (const f of low.features) expect(isShape(f.geometry)).toBe(true);
  });

  it('hay un cargador de alta resolución por país y devuelve su geometría', () => {
    expect(Object.keys(countryHighLoaders).sort()).toEqual(
      catalog.countries.map((c) => c.id).sort(),
    );
    const esp = countryHighLoaders.ESP();
    expect(esp.id).toBe('ESP');
    expect(isShape(esp.geometry)).toBe(true);
  });

  it('los ficheros de regiones contienen exactamente las regiones del catálogo', () => {
    const regions = catalog.regions as Record<string, { id: string }[]>;
    expect(Object.keys(regionLoaders).sort()).toEqual(Object.keys(regions).sort());
    for (const countryId of ['ESP', 'POL', 'USA']) {
      const fc = regionLoaders[countryId]();
      expect(fc.features.map((f) => f.id).sort()).toEqual(
        regions[countryId].map((r) => r.id).sort(),
      );
      for (const f of fc.features) expect(isShape(f.geometry)).toBe(true);
    }
  });
});

describe('presupuesto de tamaño', () => {
  const size = (file: string) => fs.statSync(path.join(GEO_DIR, file)).size;
  const maxIn = (dir: string) =>
    Math.max(
      ...fs.readdirSync(path.join(GEO_DIR, dir)).map((f: string) => size(path.join(dir, f))),
    );

  it('countries-low.json ocupa como mucho 3 MB', () => {
    expect(size('countries-low.json')).toBeLessThanOrEqual(3 * MB);
  });

  it('ningún país en alta resolución pasa de 1,5 MB', () => {
    expect(maxIn('countries-high')).toBeLessThanOrEqual(1.5 * MB);
  });

  it('ningún fichero de regiones pasa de 2 MB', () => {
    expect(maxIn('regions')).toBeLessThanOrEqual(2 * MB);
  });
});
