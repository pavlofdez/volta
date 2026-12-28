import { computeStats } from '../computeStats';

describe('computeStats', () => {
  it('cuenta 195 países repartidos entre los continentes', () => {
    const { countries, continents } = computeStats({});
    expect(countries).toEqual({ done: 0, total: 195 });
    expect(continents.reduce((sum, c) => sum + c.total, 0)).toBe(195);
  });

  it('visitado y vivido cuentan como visitado; quiero ir, no', () => {
    const stats = computeStats({ FRA: 'visited', PRT: 'lived', JPN: 'wantToVisit' });
    expect(stats.countries.done).toBe(2);
    expect(stats.lived).toBe(1);
    expect(stats.wantToVisit).toBe(1);
    expect(stats.continents.find((c) => c.id === 'europe')?.done).toBe(2);
  });

  it('una región visitada suma su país una sola vez', () => {
    const stats = computeStats({ 'ES-AN': 'visited', 'ES-MD': 'visited', 'ES-CT': 'wantToVisit' });
    expect(stats.countries.done).toBe(1);
    expect(stats.regions).toEqual([{ id: 'ESP', label: 'España', done: 2, total: 19 }]);
  });

  it('una ciudad suma en ciudades, en su región y en su país', () => {
    const stats = computeStats({ 'city-3128760': 'visited' });
    expect([stats.cities, stats.countries.done, stats.regions[0].done]).toEqual([1, 1, 1]);
  });

  it('respeta la forma de contar y el continente elegidos', () => {
    const visited = { KOS: 'visited', GRL: 'visited', TUR: 'visited' } as const;
    const total = (counting: 'un' | 'recognized' | 'all') =>
      computeStats(visited, { counting, continents: {} }).countries;
    expect(total('un')).toEqual({ done: 1, total: 195 });
    expect(total('recognized')).toEqual({ done: 2, total: 197 });
    expect(total('all').done).toBe(3);

    const europe = (continents: Record<string, 'europe'>) =>
      computeStats({ TUR: 'visited' }, { counting: 'un', continents }).continents.find(
        (c) => c.id === 'europe',
      );
    expect(europe({ TUR: 'europe' })!.done).toBe(1);
    expect(europe({ TUR: 'europe' })!.total).toBe(europe({})!.total + 1);
  });

  it('los territorios van aparte', () => {
    const stats = computeStats({ GRL: 'visited', KOS: 'visited', TWN: 'visited', PSE: 'visited' });
    expect(stats.countries.done).toBe(1);
    expect(stats.territories).toBe(3);
  });
});
