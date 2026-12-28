import { findCity } from '@/data/cities';

import { findCityNear, visibleCities } from '../cityMarkers';

const IBERIA: [number, number, number, number] = [-10, 35, 5, 45];
const names = (cities: { name: string }[]) => cities.map((c) => c.name);

describe('visibleCities', () => {
  it('de lejos enseña pocas y de cerca muchas, siempre con las importantes', () => {
    const far = names(visibleCities(IBERIA, 4, []));
    const near = names(visibleCities(IBERIA, 7, []));
    expect(far).toEqual(expect.arrayContaining(['Madrid', 'Barcelona']));
    expect(far).not.toContain('Sitges');
    expect(near.length).toBeGreaterThan(far.length * 4);
  });

  it('no cambia las ciudades al mover un poco el mapa', () => {
    const before = names(visibleCities(IBERIA, 5, []));
    const after = names(visibleCities([-9, 35.5, 6, 45.5], 5, []));
    expect(after).toEqual(expect.arrayContaining(before.filter((n) => n === 'Madrid')));
    expect(before.filter((n) => !after.includes(n)).length).toBeLessThan(before.length * 0.2);
  });

  it('las marcadas se ven aunque sean pequeñas o estén fuera', () => {
    const sitges = 'city-3108877';
    expect(findCity(sitges)?.name).toBe('Sitges');
    expect(visibleCities([100, 0, 120, 20], 4, [sitges]).map((c) => c.id)).toContain(sitges);
  });

  it('no dibuja demasiadas a la vez', () => {
    for (const zoom of [1, 3, 5, 7, 9]) {
      const w = (360 * 400) / (512 * 2 ** zoom);
      const h = w * 1.4;
      const count = visibleCities(
        [10 - w / 2, 50 - h / 2, 10 + w / 2, 50 + h / 2],
        zoom,
        [],
      ).length;
      expect([zoom, count < 500]).toEqual([zoom, true]);
    }
  });
});

describe('findCityNear', () => {
  const cities = visibleCities(IBERIA, 5, []);

  it('acierta cerca del punto y no lejos', () => {
    expect(findCityNear(cities, [-3.72, 40.45], 5)?.name).toBe('Madrid');
    expect(findCityNear(cities, [-12, 40], 5)).toBeNull();
  });
});
