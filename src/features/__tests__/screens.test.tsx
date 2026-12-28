import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Switch, Text, TextInput } from 'react-native';

import PassportScreen from '@/app/(tabs)/passport';
import TripsScreen from '@/app/(tabs)/trips';
import AccountScreen from '@/app/account';
import PlacesScreen from '@/app/places';
import SettingsScreen from '@/app/settings';
import StampsScreen from '@/app/stamps';
import TripScreen from '@/app/trip';
import TripStatsScreen from '@/app/trip-stats';
import { PlaceSheet } from '@/features/places/PlaceSheet';
import { MapPanel } from '@/features/map/MapPanel';

const mockSetStatus = jest.fn();
const mockUpdate = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));
jest.mock('@react-native-vector-icons/material-design-icons/static', () => ({
  MaterialDesignIcons: () => null,
}));
jest.mock('@/features/settings/useBackup', () => ({
  useBackup: () => ({ busy: false, exportBackup: jest.fn(), importBackup: jest.fn() }),
}));
jest.mock('@/features/passport/shareImage', () => ({ shareImage: jest.fn() }));
jest.mock('react-native-svg', () => {
  const Empty = () => null;
  const names = ['Path', 'Defs', 'LinearGradient', 'Rect', 'Stop', 'Circle', 'Text', 'TextPath'];
  return { __esModule: true, default: Empty, ...Object.fromEntries(names.map((n) => [n, Empty])) };
});
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
const mockRegister = jest.fn(() => Promise.resolve());
jest.mock('@/store/account', () => ({
  useAccount: () => ({ session: null, lastUrl: '', expired: false, register: mockRegister }),
}));
jest.mock('@/store/updates', () => ({
  useUpdates: () => ({
    supported: true,
    version: '1.0.0',
    state: { step: 'downloading', release: { version: '1.1.0', size: 95e6 }, progress: 0.42 },
    advance: jest.fn(),
  }),
}));
jest.mock('@/features/sync/server', () => ({
  ...jest.requireActual('@/features/sync/server'),
  checkServer: jest.fn(() => Promise.resolve()),
}));
const mockSaveTrip = jest.fn(() => Promise.resolve());
const mockTrip = {
  id: 't1',
  name: '',
  startDate: '2025-08-12',
  endDate: '2025-08-20',
  places: ['ITA', 'city-3169070'],
};
jest.mock('@/store/trips', () => ({
  newTripId: () => 'nuevo',
  useTrips: () => ({ trips: [mockTrip], saveTrip: mockSaveTrip, deleteTrip: jest.fn() }),
  useTravelStatuses: () => ({ 'ES-AN': 'visited', JPN: 'wantToVisit' }),
}));
jest.mock('@/store/preferences', () => ({
  MAP_MODES: ['countries', 'cities', 'regions'],
  usePreferences: () => ({
    theme: 'dark',
    colorSet: 'classic',
    counting: 'un',
    continents: {},
    mapMode: 'countries',
    hiddenStatuses: ['lived'],
    update: mockUpdate,
  }),
}));
jest.mock('@/store/countryStatus', () => ({
  STATUS_LABELS: { visited: 'Visitado', wantToVisit: 'Quiero ir', lived: 'He vivido' },
  useCountryStatuses: () => ({ 'ES-AN': 'visited', JPN: 'wantToVisit' }),
  useSetCountryStatus: () => mockSetStatus,
}));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const texts = (tree: ReactTestRenderer) =>
  tree.root.findAllByType(Text).map((node) => [node.props.children].flat(9).join(''));

function render(element: React.ReactElement) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  return tree;
}

const press = (tree: ReactTestRenderer, label: string) =>
  act(() => {
    let node = tree.root
      .findAllByType(Text)
      .findLast((t) => [t.props.children].flat(9).join('') === label)!.parent;
    while (node && !node.props.onPress) node = node.parent;
    node!.props.onPress();
  });

it('buscar una región y marcarla desde la lista', () => {
  const tree = render(<PlacesScreen />);
  act(() => tree.root.findByType(TextInput).props.onChangeText('galicia'));
  press(tree, 'Galicia');
  press(tree, 'Visitado'); // El último es el de la ficha; el primero, el filtro
  expect(mockSetStatus).toHaveBeenCalledWith('ES-GA', 'visited');
});

it('el buscador de la ficha filtra ciudades y regiones del país', () => {
  const tree = render(<PlaceSheet placeId="ESP" onClose={jest.fn()} />);
  const search = (text: string) =>
    act(() => tree.root.findByType(TextInput).props.onChangeText(text));
  search('sitg');
  expect(texts(tree)).toContain('Sitges');
  expect(texts(tree)).not.toContain('Madrid');
  act(() =>
    tree.root.findAllByProps({ accessibilityLabel: 'Visitado: Sitges' })[0].props.onPress(),
  );
  expect(mockSetStatus).toHaveBeenLastCalledWith('city-3108877', 'visited');

  press(tree, 'Regiones');
  expect(tree.root.findByType(TextInput).props.value).toBe('');
  search('arag');
  expect(texts(tree)).toContain('Aragón');
  search('xyz');
  expect(texts(tree)).toContain('Sin resultados para «xyz»');
});

it('el panel del mapa cambia de vista, filtra y cambia el tema', () => {
  const tree = render(<MapPanel onClose={jest.fn()} />);
  press(tree, 'Regiones');
  expect(mockUpdate).toHaveBeenLastCalledWith({ mapMode: 'regions' });

  press(tree, 'Filtro');
  const [visited, , lived] = tree.root.findAllByType(Switch);
  expect([visited.props.value, lived.props.value]).toEqual([true, false]);
  act(() => lived.props.onValueChange(true));
  expect(mockUpdate).toHaveBeenLastCalledWith({ hiddenStatuses: [] });

  act(() => tree.root.findAllByProps({ accessibilityLabel: 'Volver' })[0].props.onPress());
  press(tree, 'Tema');
  press(tree, 'Claro');
  expect(mockUpdate).toHaveBeenLastCalledWith({ theme: 'light' });
});

it('se conecta a un servidor y se crea la cuenta con una invitación', async () => {
  const tree = render(<AccountScreen />);
  const type = (label: string, text: string) =>
    act(() =>
      tree.root
        .findAllByType(TextInput)
        .find((input) => input.props.accessibilityLabel === label)!
        .props.onChangeText(text),
    );
  type('Dirección del servidor', 'volta.ejemplo.com');
  await act(async () => press(tree, 'Conectar'));
  expect(texts(tree)).toContain('volta.ejemplo.com');
  expect(texts(tree).join()).toContain('La persona que administra este servidor puede acceder');
  press(tree, 'Tengo una invitación');
  type('Código de invitación', ' abc ');
  type('Usuario', 'ana');
  type('Contraseña', 'una contraseña');
  await act(async () => press(tree, 'Crear cuenta'));
  expect(mockRegister).toHaveBeenCalledWith(
    'https://volta.ejemplo.com',
    'abc',
    'ana',
    'una contraseña',
  );
});

it('la configuración cambia el recuento y el continente de un país', () => {
  const tree = render(<SettingsScreen />);
  expect(texts(tree)).toEqual(expect.arrayContaining(['195', '197', '243']));
  press(tree, 'Países y territorios');
  expect(mockUpdate).toHaveBeenLastCalledWith({ counting: 'all' });
  act(() => tree.root.findAllByProps({ accessibilityLabel: 'Turquía: Europa' })[0].props.onPress());
  expect(mockUpdate).toHaveBeenLastCalledWith({ continents: { TUR: 'europe' } });
});

it('el filtro muestra el país heredado y su región', () => {
  const tree = render(<PlacesScreen />);
  press(tree, 'Visitado');
  const shown = texts(tree);
  expect(shown).toEqual(expect.arrayContaining(['España', 'Andalucía']));
  expect(shown).not.toContain('Japón');
});

it('el pasaporte se dibuja con los datos guardados', () => {
  const shown = texts(render(<PassportScreen />));
  expect(shown).toEqual(expect.arrayContaining(['España', '1/19', '5%']));
  expect(shown).not.toContain('Japón');
});

it('los viajes se agrupan por año, con su duración', () => {
  const shown = texts(render(<TripsScreen />));
  expect(shown).toEqual(
    expect.arrayContaining(['2025', 'Italia', '12–20 ago 2025 · 9 días', '9 d']),
  );
});

it('crear un viaje: sin lugares no se puede guardar', async () => {
  const tree = render(<TripScreen />);
  const saveButton = () =>
    tree.root.findAll((n) => n.props.disabled === true && n.props.accessibilityRole === 'button');
  expect(saveButton().length).toBeGreaterThan(0);
  press(tree, 'Añadir países o ciudades');
  act(() => tree.root.findByType(TextInput).props.onChangeText('lisboa'));
  press(tree, 'Lisboa');
  act(() => tree.root.findAllByProps({ accessibilityLabel: 'Listo' })[0].props.onPress());
  expect(saveButton()).toHaveLength(0);
  await act(async () => press(tree, 'Guardar viaje'));
  expect(mockSaveTrip).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'nuevo', name: '', places: ['city-2267057'] }),
  );
});

it('las estadísticas de viajes se filtran por año y los sellos por visitados', () => {
  const stats = render(<TripStatsScreen />);
  expect(texts(stats)).toContain('Viajes por año');
  act(() => {
    const chip = stats.root.findAllByProps({ accessibilityRole: 'button' });
    chip
      .find((n) => n.props.onPress && n.findAllByType(Text)[0]?.props.children === '2025')!
      .props.onPress();
  });
  expect(texts(stats)).toContain('Viajes por mes en 2025');

  const stamps = render(<StampsScreen />);
  expect(texts(stamps)).toContain('Afganistán');
  press(stamps, 'Solo visitados');
  expect(texts(stamps)).toContain('España');
  expect(texts(stamps)).not.toContain('Afganistán');
});
