import { daysInclusive, formatRange, fromIsoDate, toIsoDate } from '@/lib/dates';

import { stampDesign } from '../stampDesign';
import {
  computeTripStats,
  firstVisits,
  type Trip,
  tripSections,
  tripsPerMonth,
  tripsPerYear,
  tripTitle,
  withTrips,
} from '../trips';

const TODAY = '2026-12-26';
const trip = (id: string, startDate: string, endDate: string, places: string[]): Trip => ({
  id,
  name: '',
  startDate,
  endDate,
  places,
});
const BARCELONA = 'city-3128760';
const past = trip('past', '2023-03-01', '2023-03-05', ['ITA', 'FRA']);
const newYear = trip('newYear', '2025-12-28', '2026-01-03', [BARCELONA]);
const ongoing = trip('ongoing', '2026-12-24', '2027-01-02', ['ITA']);
const future = trip('future', '2027-05-01', '2027-05-10', ['JPN']);
const farFuture = trip('farFuture', '2028-05-01', '2028-05-10', ['JPN']);
const all = [future, past, farFuture, ongoing, newYear];

describe('fechas', () => {
  it('cuenta los días con el primero y el último, también con cambio de hora', () => {
    expect(daysInclusive('2026-08-12', '2026-08-12')).toBe(1);
    expect(daysInclusive('2026-03-28', '2026-03-30')).toBe(3);
    expect(daysInclusive('2025-12-28', '2026-01-03')).toBe(7);
    expect(toIsoDate(fromIsoDate('2026-01-31'))).toBe('2026-01-31');
  });

  it('escribe los intervalos sin repetir lo que no hace falta', () => {
    expect(formatRange('2026-08-12', '2026-08-12')).toBe('12 ago 2026');
    expect(formatRange('2026-08-12', '2026-08-20')).toBe('12–20 ago 2026');
    expect(formatRange('2026-07-28', '2026-08-03')).toBe('28 jul – 3 ago 2026');
    expect(formatRange('2025-12-28', '2026-01-03')).toBe('28 dic 2025 – 3 ene 2026');
  });
});

describe('viajes', () => {
  it('los empezados cuentan como visitados sin rebajar lo marcado; los futuros no', () => {
    expect(withTrips({ ITA: 'lived', FRA: 'wantToVisit' }, all, TODAY)).toEqual({
      ITA: 'lived',
      FRA: 'visited',
      [BARCELONA]: 'visited',
    });
  });

  it('suma días hasta hoy, países y ciudades', () => {
    expect(computeTripStats(all, TODAY)).toMatchObject({
      trips: 3,
      days: 5 + 7 + 3,
      continents: 1,
      countries: { done: 3, total: 195 },
      cities: 1,
    });
  });

  it('separa en curso, próximos y años', () => {
    expect(tripSections(all, TODAY).map((s) => [s.title, s.data.map((t) => t.id)])).toEqual([
      ['En curso', ['ongoing']],
      ['Próximos', ['future', 'farFuture']],
      ['2025', ['newYear']],
      ['2023', ['past']],
    ]);
  });

  it('el gráfico incluye los años y meses sin viajes', () => {
    const started = [past, newYear, ongoing];
    expect(tripsPerYear(started).map((y) => y.count)).toEqual([1, 0, 1, 1]);
    expect(tripsPerYear([])).toEqual([]);
    expect(tripsPerMonth(started)).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
  });

  it('el sello lleva la fecha de la primera visita', () => {
    expect(firstVisits(all, TODAY).find((v) => v.countryId === 'ITA')?.date).toBe('2023-03-01');
    expect(firstVisits(all, TODAY).map((v) => v.countryId)).not.toContain('JPN');
  });

  it('sin nombre, el título son los países', () => {
    expect(tripTitle(past)).toBe('Italia y Francia');
    expect(tripTitle(newYear)).toBe('España');
    expect(tripTitle({ ...past, name: 'Interraíl' })).toBe('Interraíl');
    expect(tripTitle({ ...past, places: ['ITA', 'FRA', 'ESP', 'PRT'] })).toBe(
      'Italia, Francia y 2 más',
    );
  });
});

it('todos los países tienen sello con silueta', () => {
  for (const id of ['ESP', 'USA', 'VAT', 'FJI', 'ATA', 'KIR']) {
    const design = stampDesign(id);
    expect(design.silhouette.length).toBeGreaterThan(20);
    expect(design.silhouette).not.toMatch(/NaN|Infinity/);
  }
});
