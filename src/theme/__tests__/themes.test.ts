import { contrast } from '../color';
import { buildTheme, COLOR_SET_NAMES, THEME_NAMES } from '../themes';

const all = THEME_NAMES.flatMap((name) => COLOR_SET_NAMES.map((set) => [name, set] as const));

it.each(all)('los textos de %s con %s se leen bien', (name, set) => {
  const { colors, onStatus } = buildTheme(name, set);
  for (const surface of [colors.background, colors.surface]) {
    for (const text of ['text', 'textMuted', 'accent', 'highlight'] as const) {
      const ratio = contrast(colors[text], surface);
      expect([text, surface, ratio >= 4.5 || ratio]).toEqual([text, surface, true]);
    }
  }
  expect(contrast(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.mapLabel, colors.mapLabelHalo)).toBeGreaterThanOrEqual(4.5);
  for (const status of ['visited', 'wantToVisit', 'lived'] as const) {
    expect(contrast(onStatus[status], colors[status])).toBeGreaterThanOrEqual(3);
  }
});

it('devuelve siempre el mismo objeto, para no recalcular los estilos', () => {
  expect(buildTheme('dark', 'coral')).toBe(buildTheme('dark', 'coral'));
});
