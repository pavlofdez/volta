import { countryPaths, MINI_MAP, pathsByStatus } from '../worldPaths';

describe('worldPaths', () => {
  it('dibuja todos los países menos la Antártida, dentro del lienzo', () => {
    const paths = countryPaths();
    expect(paths.size).toBe(244);
    expect(paths.has('ATA')).toBe(false);
    for (const [id, path] of paths) {
      expect(path).not.toMatch(/NaN|Infinity/);
      const [, x, y] = path.match(/^M(-?[\d.]+) (-?[\d.]+)/)!.map(Number);
      expect([id, x >= 0 && x <= MINI_MAP.width]).toEqual([id, true]);
      expect([id, y >= 0 && y <= MINI_MAP.height]).toEqual([id, true]);
    }
  });

  it('agrupa los países por estado', () => {
    const grouped = pathsByStatus({ ESP: 'visited', PRT: 'visited', JPN: 'wantToVisit' });
    const paths = countryPaths();
    expect(grouped.visited).toContain(paths.get('ESP'));
    expect(grouped.visited).toContain(paths.get('PRT'));
    expect(grouped.wantToVisit).toBe(paths.get('JPN'));
    expect(grouped.lived).toBeUndefined();
    expect(grouped.none).not.toContain(paths.get('ESP'));
  });
});
