#!/usr/bin/env node
// Pipeline de datos geográficos: Natural Earth -> assets de la app.
//
// Uso: npm run data:build
//
// Genera:
//   assets/geo/countries-low.json         Todos los países, baja resolución (vista mundial)
//   assets/geo/countries-high/<ID>.json   Un país en alta resolución (se carga al hacer zoom)
//   assets/geo/regions/<ID>.json          Regiones de un país (se cargan bajo demanda)
//   src/data/generated/catalog.json       Metadatos: nombres, continente, bbox, punto de etiqueta...
//   src/data/generated/geoIndex.ts        Cargadores perezosos (require) de los assets anteriores
//
// El script es determinista: con los mismos datos de entrada genera exactamente los mismos ficheros.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mapshaper from 'mapshaper';
import {
  NE_BASE_URL,
  SOURCES,
  SIMPLIFY,
  REGION_GROUPS,
  CONTINENTS,
  UN_REGION_TO_CONTINENT,
  KIND_BY_NE_TYPE,
  EXCLUDED_COUNTRY_IDS,
} from './config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE_DIR = path.join(ROOT, 'scripts/data/.cache');
const GEO_DIR = path.join(ROOT, 'assets/geo');
const GENERATED_DIR = path.join(ROOT, 'src/data/generated');

const ISO_3166_2 = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** Descarga un fichero de Natural Earth si no está ya en la caché local. */
async function fetchSource(fileName) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const target = path.join(CACHE_DIR, fileName);
  if (fs.existsSync(target)) return target;
  const url = `${NE_BASE_URL}/${fileName}`;
  console.log(`  descargando ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Error ${res.status} al descargar ${url}`);
  fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  return target;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};

/**
 * Simplifica una o varias capas GeoJSON y añade a cada feature un punto interior (para
 * etiquetas) en `_lx`/`_ly`. Las capas de una misma llamada comparten topología: un borde
 * común a varias se simplifica una sola vez y queda idéntico en todas.
 */
async function simplifyLayers(layers, { interval, precision }, before = '') {
  const names = Object.keys(layers);
  const files = names.map((name) => `${name}.json`);
  const input = Object.fromEntries(names.map((n) => [`${n}.json`, JSON.stringify(layers[n])]));
  const commands = [
    `-i ${files.join(' ')} combine-files`,
    before,
    `-simplify interval=${interval} keep-shapes`,
    `-each "_lx=this.innerX, _ly=this.innerY" target=*`,
    // La precisión solo tiene efecto en el -o que escribe la salida
    `-o target=* precision=${precision} format=geojson`,
  ].join(' ');
  const out = await mapshaper.applyCommands(commands, input);
  return Object.fromEntries(names.map((n) => [n, JSON.parse(out[`${n}.json`])]));
}

/** Bounding box [minLon, minLat, maxLon, maxLat] de una geometría Polygon/MultiPolygon. */
function geometryBBox(geometry) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    for (const [x, y] of polygon[0]) {
      // Solo el anillo exterior: los huecos siempre quedan dentro
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return [minX, minY, maxX, maxY].map(round4);
}

const round4 = (n) => Math.round(n * 1e4) / 1e4;

/** Área aproximada (en grados², fórmula del lazo) del anillo exterior de un polígono. */
function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return Math.abs(sum / 2);
}

/**
 * BBox "de enfoque" para la cámara: solo los polígonos con al menos un 20 % del área del mayor.
 * Así, al centrar Francia no se encuadran también la Guayana Francesa y Reunión.
 */
function focusBBox(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const areas = polygons.map((poly) => ringArea(poly[0]));
  const largest = Math.max(...areas);
  const main = polygons.filter((_, i) => areas[i] >= largest * 0.2);
  return geometryBBox({ type: 'MultiPolygon', coordinates: main });
}

/** Separa el punto de etiqueta calculado por mapshaper y deja solo el `id` en las propiedades. */
function stripFeature(feature) {
  const { _lx, _ly, ...rest } = feature.properties;
  return {
    feature: {
      type: 'Feature',
      id: rest.id,
      properties: { id: rest.id },
      geometry: feature.geometry,
    },
    label: [round4(_lx), round4(_ly)],
  };
}

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// ---------------------------------------------------------------------------
// Países
// ---------------------------------------------------------------------------

/**
 * Elige un ID estable para cada país: el ISO 3166-1 alfa-3 cuando existe y no choca con otro,
 * y si no, el ADM0_A3 de Natural Earth (p. ej. KOS para Kosovo).
 */
function assignCountryIds(features) {
  const adm0 = new Set(features.map((f) => f.properties.ADM0_A3));
  const isoCount = new Map();
  for (const f of features) {
    const iso = f.properties.ISO_A3_EH;
    if (iso && iso !== '-99') isoCount.set(iso, (isoCount.get(iso) ?? 0) + 1);
  }
  const ids = new Map();
  for (const f of features) {
    const { ADM0_A3, ISO_A3_EH } = f.properties;
    const isoUsable =
      ISO_A3_EH &&
      ISO_A3_EH !== '-99' &&
      isoCount.get(ISO_A3_EH) === 1 &&
      (ISO_A3_EH === ADM0_A3 || !adm0.has(ISO_A3_EH));
    ids.set(ADM0_A3, isoUsable ? ISO_A3_EH : ADM0_A3);
  }
  return ids;
}

function continentOf(props) {
  return CONTINENTS[props.CONTINENT] ?? UN_REGION_TO_CONTINENT[props.REGION_UN] ?? 'oceania';
}

async function buildCountries() {
  console.log('Países');
  const source = readJson(await fetchSource(SOURCES.countries));
  const idByAdm0 = assignCountryIds(source.features);

  // SOV_A3 de Natural Earth usa códigos propios (FR1, US1...). El soberano es el feature
  // cuyo ADMIN coincide con SOVEREIGNT (p. ej. "France" para la Polinesia Francesa).
  const sovereignBySov = new Map();
  for (const f of source.features) {
    const p = f.properties;
    if (p.ADMIN === p.SOVEREIGNT) sovereignBySov.set(p.SOV_A3, idByAdm0.get(p.ADM0_A3));
  }

  const meta = [];
  const input = { type: 'FeatureCollection', features: [] };
  for (const f of source.features) {
    const p = f.properties;
    const id = idByAdm0.get(p.ADM0_A3);
    if (EXCLUDED_COUNTRY_IDS.has(p.ADM0_A3)) continue;
    input.features.push({ type: 'Feature', properties: { id }, geometry: f.geometry });
    meta.push({
      id,
      name: p.NAME_ES || p.NAME,
      nameEn: p.NAME_EN || p.NAME,
      continent: continentOf(p),
      kind: KIND_BY_NE_TYPE[p.TYPE] ?? 'territory',
      sovereignId: sovereignBySov.get(p.SOV_A3) ?? id,
      // Natural Earth trae un punto de etiqueta elegido a mano: es mejor que uno calculado
      label: [round4(p.LABEL_X), round4(p.LABEL_Y)],
      // Zoom desde el que Natural Earth recomienda el nombre: menor = país más importante
      labelRank: p.MIN_LABEL,
      // Para la bandera. Unos pocos lugares sin código ISO no tienen
      iso2: /^[A-Z]{2}$/.test(p.ISO_A2_EH) ? p.ISO_A2_EH : null,
    });
  }

  const { countries: low } = await simplifyLayers({ countries: input }, SIMPLIFY.low);

  const lowFeatures = low.features.map((f) => stripFeature(f).feature).sort(byId);
  writeJson(path.join(GEO_DIR, 'countries-low.json'), {
    type: 'FeatureCollection',
    features: lowFeatures,
  });

  meta.sort(byId);
  console.log(`  ${meta.length} países`);
  return { countries: meta, idByAdm0, input };
}

/** Escribe los países en alta resolución y completa sus bbox en el catálogo. */
function writeCountriesHigh(high, countries) {
  const bboxById = new Map();
  for (const f of high.features) {
    const { feature } = stripFeature(f);
    bboxById.set(feature.id, {
      bbox: geometryBBox(feature.geometry),
      focusBBox: focusBBox(feature.geometry),
    });
    writeJson(path.join(GEO_DIR, 'countries-high', `${feature.id}.json`), feature);
  }
  for (const c of countries) Object.assign(c, bboxById.get(c.id));
}

// ---------------------------------------------------------------------------
// Regiones
// ---------------------------------------------------------------------------

/** Calcula el ID y el nombre de la región (o del grupo de regiones) de un feature admin-1. */
function regionIdentity(countryId, p) {
  const group = REGION_GROUPS[countryId];
  if (!group) {
    return { id: p.iso_3166_2, name: p.name_es || p.name, type: p.type_en || 'Region' };
  }
  if (group === 'region_cod') {
    return { id: p.region_cod.trim(), name: p.region, type: 'Region' };
  }
  const value = p[group.field];
  if (!value)
    throw new Error(`${countryId}: "${p.name}" no tiene valor en el campo ${group.field}`);
  if (group.slug) {
    return { id: `${countryId}-${slugify(value)}`, name: value, type: 'Region' };
  }
  const entry = group.map[value];
  if (!entry) throw new Error(`Región sin mapear en ${countryId}: "${value}"`);
  return { id: entry.id, name: entry.name, type: 'Region' };
}

/** "Autonomous Region in Muslim Mindanao (ARMM)" -> "AUTONOMOUS-REGION-IN-MUSLIM-MINDANAO-ARMM" */
function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toUpperCase();
}

async function buildDetail(idByAdm0, countries, countriesInput) {
  console.log('Países en detalle y regiones');
  const countryIds = new Set(countries.map((c) => c.id));
  const source = readJson(await fetchSource(SOURCES.regions));

  const items = [];
  for (const f of source.features) {
    const p = f.properties;
    const countryId = idByAdm0.get(p.adm0_a3);
    if (!countryId || !countryIds.has(countryId)) continue;
    items.push({
      countryId,
      ...regionIdentity(countryId, p),
      adm1: p.adm1_code,
      geometry: f.geometry,
    });
  }

  // Los IDs que no son ISO 3166-2 válidos o que se repiten se sustituyen por el adm1_code de NE
  const idCount = new Map();
  for (const it of items) idCount.set(it.id, (idCount.get(it.id) ?? 0) + 1);
  const isGrouped = (it) => Boolean(REGION_GROUPS[it.countryId]);
  for (const it of items) {
    // En países agrupados el ID viene de nuestra configuración: lo damos por bueno
    const valid = isGrouped(it) || (it.id && ISO_3166_2.test(it.id) && idCount.get(it.id) === 1);
    if (!valid) it.id = `${it.countryId}-${it.adm1}`;
  }

  const input = {
    type: 'FeatureCollection',
    features: items.map((it) => ({
      type: 'Feature',
      properties: { id: it.id, country: it.countryId },
      geometry: it.geometry,
    })),
  };
  const metaById = new Map(items.map((it) => [it.id, it]));

  // dissolve une las provincias de un mismo grupo (en el resto de países no cambia nada).
  // Países y regiones van juntos para que sus fronteras coincidan al superponerlos en el mapa.
  const { countries: high, regions: dissolved } = await simplifyLayers(
    { countries: countriesInput, regions: input },
    SIMPLIFY.detail,
    '-dissolve id copy-fields=country target=regions',
  );
  writeCountriesHigh(high, countries);

  const byCountry = new Map();
  for (const f of dissolved.features) {
    const country = f.properties.country;
    const { feature, label } = stripFeature(f);
    const m = metaById.get(feature.id);
    if (!byCountry.has(country)) byCountry.set(country, { features: [], meta: [] });
    const entry = byCountry.get(country);
    entry.features.push(feature);
    entry.meta.push({
      id: feature.id,
      name: m.name,
      type: m.type,
      bbox: geometryBBox(feature.geometry),
      label,
    });
  }

  const regions = {};
  for (const [country, { features, meta }] of [...byCountry].sort()) {
    // Un país con una sola "región" no aporta nada: lo omitimos
    if (features.length < 2) continue;
    features.sort(byId);
    meta.sort(byId);
    writeJson(path.join(GEO_DIR, 'regions', `${country}.json`), {
      type: 'FeatureCollection',
      features,
    });
    regions[country] = meta;
  }
  const total = Object.values(regions).reduce((n, list) => n + list.length, 0);
  console.log(`  ${total} regiones en ${Object.keys(regions).length} países`);
  return regions;
}

// ---------------------------------------------------------------------------
// Salida para la app
// ---------------------------------------------------------------------------

function writeGeoIndex(countries, regions) {
  const q = (s) => JSON.stringify(s);
  const lines = [
    '// ARCHIVO GENERADO por scripts/data/build-geodata.mjs. No editar a mano.',
    '// Cada entrada usa require() dentro de una función: Metro solo evalúa el JSON',
    '// cuando se llama al cargador, así que no se paga su coste hasta que hace falta.',
    "import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';",
    '',
    'type Shape = Polygon | MultiPolygon;',
    '',
    'export const loadCountriesLow = (): FeatureCollection<Shape> =>',
    "  require('../../../assets/geo/countries-low.json');",
    '',
    'export const countryHighLoaders: Record<string, () => Feature<Shape>> = {',
    ...countries.map(
      (c) => `  ${q(c.id)}: () => require('../../../assets/geo/countries-high/${c.id}.json'),`,
    ),
    '};',
    '',
    'export const regionLoaders: Record<string, () => FeatureCollection<Shape>> = {',
    ...Object.keys(regions).map(
      (id) => `  ${q(id)}: () => require('../../../assets/geo/regions/${id}.json'),`,
    ),
    '};',
    '',
  ];
  fs.writeFileSync(path.join(GENERATED_DIR, 'geoIndex.ts'), lines.join('\n'));
}

async function main() {
  // Empezamos de cero para no dejar ficheros huérfanos de ejecuciones anteriores
  fs.rmSync(GEO_DIR, { recursive: true, force: true });
  fs.mkdirSync(GENERATED_DIR, { recursive: true });

  const { countries, idByAdm0, input } = await buildCountries();
  const regions = await buildDetail(idByAdm0, countries, input);

  for (const c of countries) c.regionCount = regions[c.id]?.length ?? 0;

  writeJson(path.join(GENERATED_DIR, 'catalog.json'), {
    source: 'Natural Earth 1:10m (dominio público)',
    countries,
    regions,
  });
  writeGeoIndex(countries, regions);
  console.log('Listo.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
