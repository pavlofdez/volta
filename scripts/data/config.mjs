// Configuración del pipeline de datos geográficos (Natural Earth -> assets de la app).
// Natural Earth es de dominio público: https://www.naturalearthdata.com/about/terms-of-use/

export const NE_BASE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';

export const SOURCES = {
  countries: 'ne_10m_admin_0_countries.geojson',
  regions: 'ne_10m_admin_1_states_provinces.geojson',
};

// Niveles de simplificación (mapshaper, intervalo en metros entre vértices).
// - low: vista mundial, siempre cargada.
// - detail: países en alta resolución y regiones, cargados bajo demanda al hacer zoom.
//   Se simplifican juntos para que sus fronteras coincidan.
export const SIMPLIFY = {
  low: { interval: 12000, precision: 0.001 },
  detail: { interval: 300, precision: 0.0001 },
};

// Presupuestos de tamaño (bytes) que validan los tests.
export const SIZE_BUDGET = {
  countriesLow: 3 * 1024 * 1024,
  countryHighMax: 1.5 * 1024 * 1024,
  regionsFileMax: 2 * 1024 * 1024,
};

// Países cuyas regiones agrupamos en un nivel superior (p. ej. provincias -> comunidades),
// porque el admin-1 de Natural Earth es demasiado fino para marcar "he estado allí".
// Tres modos:
//   { field, map }   tabla manual: valor del campo -> { id ISO 3166-2, nombre }
//   'region_cod'     el campo `region_cod` de Natural Earth ya es un código ISO válido
//   { field, slug }  no hay código ISO para el grupo: ID generado `<PAÍS>-<slug del nombre>`
// España necesita tabla manual porque `region_cod` tiene errores
// (Ceuta y Melilla comparten código, Baleares sale como ES.PM, etc.).
export const REGION_GROUPS = {
  ESP: {
    field: 'region',
    map: {
      Andalucía: { id: 'ES-AN', name: 'Andalucía' },
      Aragón: { id: 'ES-AR', name: 'Aragón' },
      Asturias: { id: 'ES-AS', name: 'Asturias' },
      'Canary Is.': { id: 'ES-CN', name: 'Canarias' },
      Cantabria: { id: 'ES-CB', name: 'Cantabria' },
      'Castilla y León': { id: 'ES-CL', name: 'Castilla y León' },
      'Castilla-La Mancha': { id: 'ES-CM', name: 'Castilla-La Mancha' },
      Cataluña: { id: 'ES-CT', name: 'Cataluña' },
      Ceuta: { id: 'ES-CE', name: 'Ceuta' },
      Extremadura: { id: 'ES-EX', name: 'Extremadura' },
      'Foral de Navarra': { id: 'ES-NC', name: 'Navarra' },
      Galicia: { id: 'ES-GA', name: 'Galicia' },
      'Islas Baleares': { id: 'ES-IB', name: 'Illes Balears' },
      'La Rioja': { id: 'ES-RI', name: 'La Rioja' },
      Madrid: { id: 'ES-MD', name: 'Comunidad de Madrid' },
      Melilla: { id: 'ES-ML', name: 'Melilla' },
      Murcia: { id: 'ES-MC', name: 'Región de Murcia' },
      'País Vasco': { id: 'ES-PV', name: 'País Vasco' },
      Valenciana: { id: 'ES-VC', name: 'Comunitat Valenciana' },
    },
  },
  // Reino Unido: 232 condados y distritos -> las 4 naciones
  GBR: {
    field: 'geonunit',
    map: {
      England: { id: 'GB-ENG', name: 'Inglaterra' },
      Scotland: { id: 'GB-SCT', name: 'Escocia' },
      Wales: { id: 'GB-WLS', name: 'Gales' },
      'Northern Ireland': { id: 'GB-NIR', name: 'Irlanda del Norte' },
    },
  },
  // Francia e Italia: el `region_cod` de Natural Earth ya es un código ISO válido.
  FRA: 'region_cod',
  ITA: 'region_cod',
  // Municipios o provincias -> regiones estadísticas (sin código ISO propio)
  SVN: { field: 'region', slug: true },
  LVA: { field: 'region', slug: true },
  PHL: { field: 'region', slug: true },
  UGA: { field: 'region', slug: true },
};

// Normaliza el nombre de continente de Natural Earth a nuestras claves.
export const CONTINENTS = {
  Africa: 'africa',
  Antarctica: 'antarctica',
  Asia: 'asia',
  Europe: 'europe',
  'North America': 'north-america',
  Oceania: 'oceania',
  'South America': 'south-america',
};

// Algunos territorios de Natural Earth tienen CONTINENT = "Seven seas (open ocean)".
// Para ellos usamos la región de la ONU (REGION_UN).
export const UN_REGION_TO_CONTINENT = {
  Africa: 'africa',
  Americas: 'north-america',
  Asia: 'asia',
  Europe: 'europe',
  Oceania: 'oceania',
  Antarctica: 'antarctica',
};

// Tipos de Natural Earth -> clase de lugar en nuestro catálogo.
export const KIND_BY_NE_TYPE = {
  'Sovereign country': 'country',
  Country: 'country',
  Sovereignty: 'country',
  Dependency: 'territory',
  Lease: 'territory',
  Disputed: 'disputed',
  Indeterminate: 'disputed',
};

// Unidades de Natural Earth que no aportan nada a un mapa de viajes (bases, bancos de arena...).
export const EXCLUDED_COUNTRY_IDS = new Set([
  'ESB', // Dhekelia (base británica)
  'WSB', // Akrotiri (base británica)
  'USG', // Base de Guantánamo
  'CNM', // Zona de amortiguación de la ONU en Chipre
  'KAB', // Baikonur (arrendado)
  'BJN', // Bajo Nuevo
  'SER', // Serranilla
  'SCR', // Arrecife Scarborough
  'SPI', // Campo de Hielo Patagónico Sur
  'BRT', // Bir Tawil
  'CSI', // Islas del Mar del Coral
  'ATC', // Islas Ashmore y Cartier
  'BRI', // Isla Brasileña
]);
