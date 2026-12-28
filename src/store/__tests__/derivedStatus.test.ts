import { effectiveStatuses } from '../derivedStatus';

describe('effectiveStatuses', () => {
  it('una región visitada cuenta como país visitado', () => {
    expect(effectiveStatuses({ 'ES-AN': 'visited' })).toEqual({
      'ES-AN': 'visited',
      ESP: 'visited',
    });
  });

  it('una ciudad cuenta para su región y su país', () => {
    const barcelona = 'city-3128760';
    expect(effectiveStatuses({ [barcelona]: 'lived', ESP: 'visited' })).toEqual({
      [barcelona]: 'lived',
      'ES-CT': 'lived',
      ESP: 'lived',
    });
    expect(effectiveStatuses({ [barcelona]: 'wantToVisit' })).toEqual({
      [barcelona]: 'wantToVisit',
    });
  });

  it('gana el estado mayor, venga del país o de una región', () => {
    expect(effectiveStatuses({ ESP: 'wantToVisit', 'ES-AN': 'visited' }).ESP).toBe('visited');
    expect(effectiveStatuses({ ESP: 'lived', 'ES-AN': 'visited' }).ESP).toBe('lived');
    expect(effectiveStatuses({ 'ES-MD': 'lived', 'ES-AN': 'visited' }).ESP).toBe('lived');
  });

  it('querer ir a una región no marca el país', () => {
    expect(effectiveStatuses({ 'ES-AN': 'wantToVisit' }).ESP).toBeUndefined();
  });

  it('sin regiones marcadas respeta el estado del país', () => {
    expect(effectiveStatuses({ PRT: 'wantToVisit' })).toEqual({ PRT: 'wantToVisit' });
  });
});
