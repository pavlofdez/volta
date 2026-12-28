// Ciudades: GeoNames «cities15000» (más de 15.000 habitantes y capitales, licencia CC BY 4.0) con
// los nombres en español de Natural Earth y, donde faltan, de GeoNames. Necesita los datos de `data:build` ya generados.
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createInflateRaw, inflateRawSync } from 'node:zlib';

import { shapeContains } from '../../src/lib/geo/polygon.ts';
import { NE_BASE_URL } from './config.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CACHE_DIR = path.join(import.meta.dirname, '.cache');
const GEONAMES_URL = 'https://download.geonames.org/export/dump/cities15000.zip';
const ALT_NAMES_URL = 'https://download.geonames.org/export/dump/alternateNamesV2.zip'; // 200 MB
const NE_PLACES = 'ne_10m_populated_places.geojson';

// Barrios, lugares abandonados o históricos...: no son ciudades
const EXCLUDED_CODES = new Set(['PPLX', 'PPLQ', 'PPLW', 'PPLH', 'PPLF']);

/** Descarga un fichero si no está ya en la caché y devuelve su ruta. */
async function download(name, url) {
  const file = path.join(CACHE_DIR, name);
  if (!fs.existsSync(file)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Error ${res.status} al descargar ${url}`);
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    // Con otro nombre hasta que termina: una descarga a medias no debe quedarse en la caché
    fs.writeFileSync(`${file}.tmp`, Buffer.from(await res.arrayBuffer()));
    fs.renameSync(`${file}.tmp`, file);
  }
  return file;
}

const cached = async (name, url) => fs.readFileSync(await download(name, url));

/** Contenido del primer fichero de un zip. */
function unzipFirst(zip) {
  const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
  return inflateRawSync(zip.subarray(start)).toString('utf8');
}

/** Líneas de un fichero de un zip grande, sin cargarlo entero (descomprimido no cabe en memoria). */
async function* zipLines(zipPath, entryName) {
  const zip = fs.readFileSync(zipPath);
  // Índice del zip: ahí están los tamaños, que en la cabecera de cada fichero pueden faltar
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    if (name === entryName) {
      const header = zip.readUInt32LE(at + 42);
      const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
      const inflate = createInflateRaw();
      inflate.end(zip.subarray(start, start + size));
      yield* createInterface({ input: inflate, crlfDelay: Infinity });
      return;
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`${entryName} no está en ${zipPath}`);
}

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const round = (n) => Math.round(n * 1e4) / 1e4;

/** Distancia (en grados, corregida por latitud) al vértice más cercano. */
function distanceTo(geometry, [lng, lat]) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const scale = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const [ring] of polygons) {
    for (const [x, y] of ring) best = Math.min(best, Math.hypot((x - lng) * scale, y - lat));
  }
  return best;
}

/** Feature que contiene el punto; en la costa simplificada puede no haberla: la más cercana. */
function locate(features, point, maxDistance = Infinity) {
  const hit = features.find((f) => shapeContains(f.geometry, point));
  if (hit) return hit.id;
  let best = null;
  let bestDistance = maxDistance;
  for (const f of features) {
    const distance = distanceTo(f.geometry, point);
    if (distance < bestDistance) [best, bestDistance] = [f.id, distance];
  }
  return best;
}

const rows = unzipFirst(await cached('cities15000.zip', GEONAMES_URL))
  .trim()
  .split('\n')
  .map((line) => line.split('\t'))
  .filter((r) => !EXCLUDED_CODES.has(r[7]));

const spanishNames = new Map(
  JSON.parse(await cached(NE_PLACES, `${NE_BASE_URL}/${NE_PLACES}`))
    .features.map(({ properties: p }) => [String(p.GEONAMESID), p.NAME_ES])
    .filter(([, name]) => name),
);

// Nombres en español de GeoNames, sin los históricos ni los coloquiales
const cityIds = new Set(rows.map((r) => r[0]));
const geoNames = new Map();
const altNamesZip = await download('alternateNamesV2.zip', ALT_NAMES_URL);
for await (const line of zipLines(altNamesZip, 'alternateNamesV2.txt')) {
  const [, id, language, name, preferred, , colloquial, historic] = line.split('\t');
  if (language !== 'es' || colloquial === '1' || historic === '1' || !cityIds.has(id)) continue;
  if (!geoNames.has(id)) geoNames.set(id, []);
  geoNames.get(id).push({ name, preferred: preferred === '1' });
}

// Donde se habla español el nombre local ya vale: las «traducciones» son variantes o errores
const SPANISH_SPEAKING = new Set(
  'ES MX AR CO PE VE CL EC GT CU BO DO HN PY SV NI CR PA UY PR GQ'.split(' '),
);
// Los nombres de GeoNames los aportan voluntarios. De las ciudades pequeñas solo se aceptan los que
// se parecen al original; de las grandes, todos, porque están más revisados
const TRUSTED_POPULATION = 90_000;
const MIN_SIMILARITY = 0.6;
const NOT_A_CITY_NAME =
  /^(Municipio|Provincia|Distrito|Delegación|Condado|Ciudad de|Ciudad del|Pueblo|Ruinas)\b|Districto|[()\d]/;

// Revisados a mano: son otra ciudad, se confunden con otra o no se usan
const WRONG_NAMES = new Set(
  'Aenew,Bahawalpur,Boca de Ratones,Corat,Deanew,Gjong Xoai,Halabdscha,Jamán,Luisburgo,Maluko,Pekin,Peñarol,Plasencia,Susa,Šarypovo'.split(
    ',',
  ),
);

const plain = (name) =>
  name
    .normalize('NFD')
    .replace(/[^\p{L}]/gu, '')
    .toLowerCase();

/** De 0 a 1, según cuántas letras hay que cambiar para pasar de un nombre a otro. */
function similarity(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let k = 1; k <= b.length; k++) {
      next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
    }
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

/** Nombre en español: el de Natural Earth o, si no lo tiene, el de GeoNames si es de fiar. */
function spanishName(id, original, iso2, population) {
  const fromNaturalEarth = spanishNames.get(id);
  if (fromNaturalEarth) return fromNaturalEarth;
  if (SPANISH_SPEAKING.has(iso2)) return original;
  const names = geoNames.get(id) ?? [];
  if (names.some((n) => n.name === original)) return original;
  const name = (names.find((n) => n.preferred) ?? names[0])?.name;
  if (!name || WRONG_NAMES.has(name) || NOT_A_CITY_NAME.test(name)) return original;
  const [from, to] = [plain(original), plain(name)];
  // Solo pierde los acentos: no es una traducción
  if (from === to && name === original.normalize('NFD').replace(/\p{M}/gu, '')) return original;
  return population >= TRUSTED_POPULATION || similarity(from, to) >= MIN_SIMILARITY
    ? name
    : original;
}

const catalog = readJson('src/data/generated/catalog.json');
// Algunos territorios comparten código con su país (AU): manda el país soberano, que va el último
const isSovereign = (c) => Number(c.sovereignId === c.id);
const countryByIso2 = new Map(
  catalog.countries
    .filter((c) => c.iso2)
    .sort((a, b) => isSovereign(a) - isSovereign(b))
    .map((c) => [c.iso2, c.id]),
);
const lowCountries = readJson('assets/geo/countries-low.json').features;
const regionCache = new Map();
const regionsOf = (id) => {
  if (!regionCache.has(id)) {
    regionCache.set(
      id,
      catalog.regions[id] ? readJson(`assets/geo/regions/${id}.json`).features : [],
    );
  }
  return regionCache.get(id);
};

// La app solo lleva los caracteres de estos rangos (assets/glyphs); si falta alguno, nombre ASCII
const ranges = new Set(
  fs
    .readdirSync(path.join(ROOT, 'assets/glyphs/NotoSansMedium'))
    .map((file) => Number(file.split('-')[0])),
);
const isDrawable = (name) =>
  [...name].every((c) => ranges.has(Math.floor(c.codePointAt(0) / 256) * 256));

const byCountry = {};
let skipped = 0;
let ascii = 0;
for (const r of rows) {
  const [id, geoName, asciiName, , lat, lng, , code, iso2] = r;
  const point = [round(Number(lng)), round(Number(lat))];
  // Sin código propio en el catálogo (Guayana Francesa, Guadalupe...): el país que hay en el mapa
  const country = countryByIso2.get(iso2) ?? locate(lowCountries, point, 1);
  if (!country) {
    skipped++;
    continue;
  }
  const original = geoName.normalize('NFC');
  let name = spanishName(id, original, iso2, Number(r[14])).normalize('NFC');
  if (!isDrawable(name)) {
    name = asciiName;
    ascii++;
  }
  const region = locate(regionsOf(country), point);
  const population = Number(r[14]);
  const alt = original !== name ? original : 0;
  // [id, nombre, otro nombre para buscar, región, lng, lat, población, ¿capital?]
  const city = [Number(id), name, alt, region ?? 0, ...point, population, code === 'PPLC' ? 1 : 0];
  (byCountry[country] ??= []).push(city);
}
for (const list of Object.values(byCountry)) list.sort((a, b) => b[7] - a[7] || b[6] - a[6]);

const sorted = Object.fromEntries(Object.entries(byCountry).sort(([a], [b]) => (a < b ? -1 : 1)));
const out = path.join(ROOT, 'src/data/generated/cities.json');
fs.writeFileSync(out, JSON.stringify(sorted));
const total = Object.values(sorted).reduce((n, list) => n + list.length, 0);
console.log(
  `${total} ciudades en ${Object.keys(sorted).length} países (${skipped} descartadas, ${ascii} con nombre ASCII), ${(fs.statSync(out).size / 1e6).toFixed(2)} MB`,
);
