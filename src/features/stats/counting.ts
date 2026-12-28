// Qué se cuenta como país y en qué continente. Lo elige el usuario en Configuración.
import catalog from '@/data/generated/catalog.json';

export const COUNTINGS = ['un', 'recognized', 'all'] as const;
export type Counting = (typeof COUNTINGS)[number];

type Country = (typeof catalog.countries)[number];

// La clasificación de Natural Earth no coincide del todo con la de la ONU, así que se corrige aquí
const NOT_IN_UN = new Set(['CYN', 'SOL', 'TWN']); // Chipre del Norte, Somalilandia, Taiwán
const ALSO_IN_UN = new Set(['ISR', 'PSE']);
const PARTLY_RECOGNIZED = new Set(['KOS', 'TWN']);
// Zonas en disputa que nadie puede visitar: el glaciar de Siachen y las islas Spratly
const NOT_A_DESTINATION = new Set(['KAS', 'PGA']);

const isInUn = (c: Country) =>
  ALSO_IN_UN.has(c.id) || (c.kind === 'country' && c.sovereignId === c.id && !NOT_IN_UN.has(c.id));

const RULES: Record<Counting, (country: Country) => boolean> = {
  un: isInUn,
  recognized: (c) => isInUn(c) || PARTLY_RECOGNIZED.has(c.id),
  all: (c) => !NOT_A_DESTINATION.has(c.id),
};

export const countedCountries = (counting: Counting): Country[] =>
  catalog.countries.filter(RULES[counting]);

export const COUNTING_INFO: Record<Counting, { label: string; description: string }> = {
  un: {
    label: 'Países de la ONU',
    description: 'Los 193 países de la ONU, el Vaticano y Palestina',
  },
  recognized: {
    label: 'ONU, Kosovo y Taiwán',
    description: 'Los 195 anteriores, Kosovo y Taiwán',
  },
  all: {
    label: 'Países y territorios',
    description: 'También Groenlandia, Puerto Rico, Hong Kong, la Antártida...',
  },
};

export const CONTINENTS = [
  ['africa', 'África'],
  ['north-america', 'Norteamérica'],
  ['south-america', 'Sudamérica'],
  ['asia', 'Asia'],
  ['europe', 'Europa'],
  ['oceania', 'Oceanía'],
  ['antarctica', 'Antártida'],
] as const;
export type Continent = (typeof CONTINENTS)[number][0];

/** Países a caballo entre dos continentes, o que se cuentan en uno u otro según a quién preguntes. */
export const TWO_CONTINENTS: Record<string, [Continent, Continent]> = {
  RUS: ['europe', 'asia'],
  TUR: ['europe', 'asia'],
  CYP: ['europe', 'asia'],
  GEO: ['europe', 'asia'],
  ARM: ['europe', 'asia'],
  AZE: ['europe', 'asia'],
  KAZ: ['europe', 'asia'],
  EGY: ['africa', 'asia'],
};

export interface CountingOptions {
  counting: Counting;
  /** Continente elegido para los países de TWO_CONTINENTS; si falta, el del catálogo. */
  continents: Record<string, Continent>;
}

export const DEFAULT_COUNTING: CountingOptions = { counting: 'un', continents: {} };

const defaultContinent = new Map(catalog.countries.map((c) => [c.id, c.continent as Continent]));

export const continentOf = (countryId: string, { continents }: CountingOptions): Continent =>
  continents[countryId] ?? defaultContinent.get(countryId)!;
