// Temas de la app y combinaciones de colores para los estados. Se eligen por separado. Para añadir
// uno: nueva entrada en THEMES o en COLOR_SETS y ya aparece en el selector.
import type { CountryStatus } from '@/store/countryStatus';
import { contrast, mix } from '@/theme/color';

type StatusColors = Record<CountryStatus, string>;

interface BaseColors {
  ocean: string;
  land: string;
  border: string;
  mapLabel: string;
  mapLabelHalo: string;
  background: string;
  /** Tarjetas, paneles y barra de pestañas. */
  surface: string;
  /** Botones y campos sobre una superficie. */
  raised: string;
  track: string;
  /** Países sin marcar en el mapa pequeño del pasaporte. */
  miniLand: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
}

export interface Palette extends BaseColors, StatusColors {
  /** Cifras destacadas: el color de «visitado», ajustado para que se lea como texto. */
  highlight: string;
}

interface ThemeDefinition {
  label: string;
  isDark: boolean;
  colors: BaseColors;
}

export const THEMES = {
  light: {
    label: 'Claro',
    isDark: false,
    colors: {
      ocean: '#cfe3ef',
      land: '#f7f4ee',
      border: '#56626c',
      mapLabel: '#2b333a',
      mapLabelHalo: '#ffffff',
      background: '#f3f4f6',
      surface: '#ffffff',
      raised: '#e9ebee',
      track: '#dfe3e7',
      miniLand: '#bcc4cb',
      text: '#1d2329',
      textMuted: '#5f6b75',
      accent: '#0068d9',
      onAccent: '#ffffff',
    },
  },
  dark: {
    label: 'Oscuro',
    isDark: true,
    colors: {
      ocean: '#17191a',
      land: '#2e3437',
      border: '#0e1011',
      mapLabel: '#d5d8da',
      mapLabelHalo: '#17191a',
      background: '#252525',
      surface: '#333333',
      raised: '#474747',
      track: '#4f4f4f',
      miniLand: '#c9c9c9',
      text: '#f5f5f5',
      textMuted: '#b0b0b0',
      accent: '#4aa3ff',
      onAccent: '#06182b',
    },
  },
  midnight: {
    label: 'Medianoche',
    isDark: true,
    colors: {
      ocean: '#0b1424',
      land: '#22334f',
      border: '#0a1120',
      mapLabel: '#cfd9ea',
      mapLabelHalo: '#0b1424',
      background: '#101b2e',
      surface: '#1a2840',
      raised: '#2a3b5a',
      track: '#31456a',
      miniLand: '#8fa3c4',
      text: '#eef3fb',
      textMuted: '#a3b2cc',
      accent: '#5aa9ff',
      onAccent: '#06182b',
    },
  },
  lavender: {
    label: 'Lavanda',
    isDark: false,
    colors: {
      ocean: '#d9d4e8',
      land: '#fbf8ff',
      border: '#6b6282',
      mapLabel: '#352c4a',
      mapLabelHalo: '#ffffff',
      background: '#f4f1fa',
      surface: '#ffffff',
      raised: '#e8e2f3',
      track: '#dcd5ea',
      miniLand: '#c2bad3',
      text: '#241d33',
      textMuted: '#655c78',
      accent: '#6b46c1',
      onAccent: '#ffffff',
    },
  },
  parchment: {
    label: 'Pergamino',
    isDark: false,
    colors: {
      ocean: '#a9c4c4',
      land: '#f3e8cf',
      border: '#7a6a4c',
      mapLabel: '#3d3220',
      mapLabelHalo: '#fbf5e6',
      background: '#f5eedd',
      surface: '#fffaf0',
      raised: '#ebe0c8',
      track: '#dfd2b5',
      miniLand: '#c7b994',
      text: '#2e2618',
      textMuted: '#6b5f48',
      accent: '#1f6f78',
      onAccent: '#ffffff',
    },
  },
} satisfies Record<string, ThemeDefinition>;

export type ThemeName = keyof typeof THEMES;
export const THEME_NAMES = Object.keys(THEMES) as ThemeName[];

// Los tres colores se distinguen también con daltonismo, aunque en «Clásico» el azul y el morado
// quedan justos
export const COLOR_SETS = {
  classic: {
    label: 'Clásico',
    colors: { visited: '#ff9a32', wantToVisit: '#2f80ed', lived: '#9b51c9' },
  },
  coral: {
    label: 'Coral',
    colors: { visited: '#e8505b', wantToVisit: '#2aa7b8', lived: '#5b4fc7' },
  },
  forest: {
    label: 'Bosque',
    colors: { visited: '#1fa187', wantToVisit: '#f0b429', lived: '#7b3fa0' },
  },
  ocean: {
    label: 'Océano',
    colors: { visited: '#14b8c4', wantToVisit: '#f2b134', lived: '#2f5fd0' },
  },
} satisfies Record<string, { label: string; colors: StatusColors }>;

export type ColorSetName = keyof typeof COLOR_SETS;
export const COLOR_SET_NAMES = Object.keys(COLOR_SETS) as ColorSetName[];

export interface Theme {
  isDark: boolean;
  colors: Palette;
  /** Color del texto y los iconos sobre cada color de estado. */
  onStatus: StatusColors;
}

const MIN_TEXT_CONTRAST = 4.5;

/** Acerca `color` al del texto hasta que se lea sobre el fondo y las tarjetas. */
function readable(color: string, { text, background, surface }: BaseColors): string {
  for (let amount = 1; amount > 0; amount -= 0.05) {
    const candidate = mix(color, text, amount);
    if (
      Math.min(contrast(candidate, background), contrast(candidate, surface)) >= MIN_TEXT_CONTRAST
    )
      return candidate;
  }
  return text;
}

const onColor = (color: string): string =>
  contrast('#ffffff', color) >= MIN_TEXT_CONTRAST ||
  contrast('#ffffff', color) > contrast('#1a1200', color)
    ? '#ffffff'
    : '#1a1200';

const cache = new Map<string, Theme>();

/** Une un tema y una combinación. Devuelve siempre el mismo objeto para la misma pareja. */
export function buildTheme(name: ThemeName, colorSet: ColorSetName): Theme {
  const key = `${name}/${colorSet}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const { isDark, colors } = THEMES[name];
  const status = COLOR_SETS[colorSet].colors;
  const theme: Theme = {
    isDark,
    colors: { ...colors, ...status, highlight: readable(status.visited, colors) },
    onStatus: {
      visited: onColor(status.visited),
      wantToVisit: onColor(status.wantToVisit),
      lived: onColor(status.lived),
    },
  };
  cache.set(key, theme);
  return theme;
}
