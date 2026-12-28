// Descarga los caracteres de Noto Sans (licencia OFL) que hacen falta para los nombres del catálogo.
// Tras ejecutarlo hay que compilar la app de nuevo: las fuentes van en la parte nativa.
import fs from 'node:fs';
import path from 'node:path';

const FONTS_URL = 'https://protomaps.github.io/basemaps-assets/fonts';
const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'assets/glyphs/NotoSansMedium');

const catalog = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/generated/catalog.json'), 'utf8'),
);
const names = [...catalog.countries, ...Object.values(catalog.regions).flat()].map((p) => p.name);
const starts = new Set(
  names.flatMap((name) => [...(name ?? '')].map((c) => (c.codePointAt(0) >> 8) * 256)),
);

fs.mkdirSync(OUT, { recursive: true });
for (const start of starts) {
  const file = `${start}-${start + 255}.pbf`;
  const response = await fetch(`${FONTS_URL}/${encodeURIComponent('Noto Sans Medium')}/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  fs.writeFileSync(path.join(OUT, file), Buffer.from(await response.arrayBuffer()));
  console.log(file);
}
