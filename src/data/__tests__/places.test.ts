import { COUNTRIES, filterPlaces, findPlace, regionsOf, searchPlaces } from '../places';

const ids = (query: string) => searchPlaces(query).map((p) => p.id);

describe('searchPlaces', () => {
  it('sin texto devuelve solo los países', () => {
    expect(searchPlaces('  ')).toHaveLength(COUNTRIES.length);
  });

  it('ignora acentos y mayúsculas', () => {
    expect(ids('PERU')[0]).toBe('PER');
    expect(ids('andalucia')[0]).toBe('ES-AN');
  });

  it('encuentra países por su nombre en inglés', () => {
    expect(ids('Germany')).toContain('DEU');
  });

  it('el nombre de un país lista también sus regiones, con el país primero', () => {
    const result = ids('españa');
    expect(result[0]).toBe('ESP');
    expect(result.filter((id) => id.startsWith('ES-'))).toHaveLength(19);
  });

  it('encuentra ciudades, primero la más importante, y también por su nombre local', () => {
    const [first] = searchPlaces('barcelona');
    expect(first).toMatchObject({ id: 'city-3128760', detail: 'Cataluña, España' });
    expect(searchPlaces('a coruna')[0]).toMatchObject({ name: 'La Coruña' });
    expect(searchPlaces('benidorm')[0].detail).toBe('Comunitat Valenciana, España');
  });

  it('las ciudades salen en español, y se encuentran también por su otro nombre', () => {
    expect(searchPlaces('prague')[0]).toMatchObject({
      name: 'Praga',
      detail: 'Praga, República Checa',
    });
    expect(searchPlaces('aachen')[0].name).toBe('Aquisgrán');
    // Las traducciones dudosas de la fuente se descartan
    expect(searchPlaces('pinerolo')[0].name).toBe('Pinerolo');
    expect(searchPlaces('auschwitz')).toEqual([]);
  });

  it('filtra una lista: primero por nombre y al final por región', () => {
    const places = ['city-3108877', 'city-3104324', 'city-3128760'].map((id) => findPlace(id)!);
    const names = (query: string) => filterPlaces(places, query).map((p) => p.name);
    expect(names('')).toHaveLength(3);
    expect(names('ZARA')).toEqual(['Zaragoza']);
    expect(names('cataluna')).toEqual(['Sitges', 'Barcelona']);
  });

  it('devuelve vacío si no hay coincidencias', () => {
    expect(ids('xyzxyz')).toEqual([]);
  });
});

it('cada país tiene su bandera y sus regiones', () => {
  expect(findPlace('ESP')).toMatchObject({ name: 'España', flag: '🇪🇸' });
  expect(findPlace('ES-AN')).toMatchObject({ detail: 'España', flag: null });
  expect(regionsOf('ESP')).toHaveLength(19);
  expect(regionsOf('ES-AN')).toEqual([]);
});
