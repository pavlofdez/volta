import { useColorScheme } from 'react-native';

import { usePreferences } from '@/store/preferences';
import { buildTheme, type Palette, type Theme } from '@/theme/themes';

/** Tema activo: el elegido por el usuario o, por defecto, el del sistema. */
export function useTheme(): Theme {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { theme, colorSet } = usePreferences();
  return buildTheme(theme === 'system' ? system : theme, colorSet);
}

/** Crea un hook de estilos que dependen del tema (se calculan una sola vez por tema). */
export function makeStyles<T>(factory: (colors: Palette) => T): () => T {
  const cache = new Map<Palette, T>();
  return function useStyles() {
    const { colors } = useTheme();
    let styles = cache.get(colors);
    if (!styles) {
      styles = factory(colors);
      cache.set(colors, styles);
    }
    return styles;
  };
}
