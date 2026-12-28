import { parsePreferences } from '../preferences';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: {} }));

const DEFAULTS = {
  theme: 'system',
  colorSet: 'classic',
  mapMode: 'countries',
  hiddenStatuses: [],
  counting: 'un',
  continents: {},
};

describe('parsePreferences', () => {
  it('usa los valores por defecto si no hay nada o está dañado', () => {
    expect(parsePreferences(null)).toEqual(DEFAULTS);
    expect(parsePreferences('{mal')).toEqual(DEFAULTS);
  });

  it('recupera lo guardado e ignora un tema desconocido', () => {
    const saved = {
      theme: 'dark',
      colorSet: 'ocean',
      mapMode: 'regions',
      hiddenStatuses: ['lived'],
      counting: 'all',
      continents: { TUR: 'europe' },
    };
    expect(parsePreferences(JSON.stringify(saved))).toEqual(saved);
    expect(parsePreferences('{"theme":"lila"}').theme).toBe('system');
    expect(parsePreferences('{"continents":{"TUR":"oceania","ESP":"asia"}}').continents).toEqual(
      {},
    );
  });
});
