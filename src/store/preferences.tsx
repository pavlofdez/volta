// Preferencias del usuario (aspecto, mapa y forma de contar los países), guardadas en el almacén clave-valor.
import Storage from 'expo-sqlite/kv-store';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

import {
  type Continent,
  COUNTINGS,
  type CountingOptions,
  DEFAULT_COUNTING,
  TWO_CONTINENTS,
} from '@/features/stats/counting';
import type { CountryStatus } from '@/store/countryStatus';
import { COLOR_SETS, type ColorSetName, type ThemeName, THEMES } from '@/theme/themes';

export const MAP_MODES = ['countries', 'cities', 'regions'] as const;
export type MapMode = (typeof MAP_MODES)[number];

export interface Preferences extends CountingOptions {
  theme: ThemeName | 'system';
  /** Colores de los estados. */
  colorSet: ColorSetName;
  mapMode: MapMode;
  /** Estados que no se pintan en el mapa. */
  hiddenStatuses: CountryStatus[];
}

const KEY = 'preferences';
const DEFAULTS: Preferences = {
  theme: 'system',
  colorSet: 'classic',
  mapMode: 'countries',
  hiddenStatuses: [],
  ...DEFAULT_COUNTING,
};

/** Solo los continentes que se pueden elegir para cada país. */
function parseContinents(saved: unknown): Record<string, Continent> {
  const chosen = (saved ?? {}) as Record<string, Continent>;
  return Object.fromEntries(
    Object.entries(TWO_CONTINENTS).flatMap(([id, options]) =>
      options.includes(chosen[id]) ? [[id, chosen[id]]] : [],
    ),
  );
}

/** Tolera datos dañados o de otra versión (por ejemplo, un tema que ya no existe). */
export function parsePreferences(json: string | null): Preferences {
  try {
    const saved = JSON.parse(json ?? '{}') as Partial<Preferences>;
    return {
      theme: saved.theme && saved.theme in THEMES ? saved.theme : DEFAULTS.theme,
      colorSet: saved.colorSet && saved.colorSet in COLOR_SETS ? saved.colorSet : DEFAULTS.colorSet,
      mapMode:
        saved.mapMode && MAP_MODES.includes(saved.mapMode) ? saved.mapMode : DEFAULTS.mapMode,
      hiddenStatuses: Array.isArray(saved.hiddenStatuses) ? saved.hiddenStatuses : [],
      counting:
        saved.counting && COUNTINGS.includes(saved.counting) ? saved.counting : DEFAULTS.counting,
      continents: parseContinents(saved.continents),
    };
  } catch {
    return DEFAULTS;
  }
}

interface PreferencesContextValue extends Preferences {
  update: (changes: Partial<Preferences>) => void;
  /** Carga las de una copia de seguridad, sin fiarse de lo que traiga. */
  restore: (saved: unknown) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  // Lectura síncrona: así la app no arranca un instante con el tema equivocado
  const [preferences, setPreferences] = useState(() => parsePreferences(Storage.getItemSync(KEY)));

  const update = useCallback(
    (changes: Partial<Preferences>) => {
      const next = { ...preferences, ...changes };
      setPreferences(next);
      Storage.setItem(KEY, JSON.stringify(next)).catch((error: unknown) => {
        console.error('[preferences] fallo al guardar', error);
      });
    },
    [preferences],
  );

  const restore = useCallback(
    (saved: unknown) => update(parsePreferences(JSON.stringify(saved ?? {}))),
    [update],
  );

  const value = useMemo(
    () => ({ ...preferences, update, restore }),
    [preferences, update, restore],
  );
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences requiere <PreferencesProvider>');
  return context;
}
