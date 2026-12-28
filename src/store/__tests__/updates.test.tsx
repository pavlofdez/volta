import { Alert, Platform } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import type { useUpdates as UseUpdates } from '@/store/updates';

const mockStorage = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockStorage.get(key) ?? null,
    setItemSync: (key: string, value: string) => void mockStorage.set(key, value),
  },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ router: { navigate: (path: string) => mockNavigate(path) } }));
const mockInstall = {
  clearDownloads: jest.fn(),
  downloadRelease: jest.fn(),
  openInstaller: jest.fn(),
};
jest.mock('@/features/updates/install', () => ({
  clearDownloads: () => mockInstall.clearDownloads(),
  downloadRelease: (...args: unknown[]) => mockInstall.downloadRelease(...args),
  openInstaller: (...args: unknown[]) => mockInstall.openInstaller(...args),
}));
let mockLatest: () => Promise<unknown>;
jest.mock('@/features/updates/releases', () => ({
  ...jest.requireActual<object>('@/features/updates/releases'),
  fetchLatestRelease: () => mockLatest(),
}));

const release = { version: '1.1.0', url: 'https://github.com/x.apk', size: 90_000_000 };
const apk = { contentUri: 'content://apk' };
let updates: ReturnType<typeof UseUpdates>;
let screen: ReactTestRenderer | undefined;
let alert: jest.SpyInstance;

/** Como la app normal: en la de desarrollo no hay actualizaciones. */
async function open() {
  Platform.OS = 'android';
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  const { UpdatesProvider, useUpdates } =
    jest.requireActual<typeof import('@/store/updates')>('@/store/updates');
  function Probe() {
    const current = useUpdates();
    updates = current;
    return null;
  }
  await act(async () => {
    screen = create(
      <UpdatesProvider>
        <Probe />
      </UpdatesProvider>,
    );
  });
}
const advance = () => act(async () => updates.advance());

beforeEach(() => {
  mockStorage.clear();
  jest.clearAllMocks();
  mockLatest = async () => release;
  mockInstall.downloadRelease.mockResolvedValue(apk);
  mockInstall.openInstaller.mockResolvedValue(undefined);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => screen?.unmount());
  (globalThis as { __DEV__?: boolean }).__DEV__ = true;
});

it('avisa una sola vez de cada versión y mira una vez al día', async () => {
  await open();
  expect(updates.state.step).toBe('available');
  expect(alert).toHaveBeenCalledTimes(1);

  await act(async () => screen?.unmount());
  await open();
  expect(updates.state.step).toBe('idle');

  mockStorage.set('update-checked-at', '0');
  await act(async () => screen?.unmount());
  await open();
  expect(updates.state.step).toBe('available');
  expect(alert).toHaveBeenCalledTimes(1);
});

it('al aceptar el aviso descarga y abre el instalador', async () => {
  await open();
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find(({ text }) => text === 'Actualizar')!.onPress!());
  expect(mockNavigate).toHaveBeenCalledWith('/settings');
  expect(mockInstall.openInstaller).toHaveBeenCalledWith(apk);
  expect(updates.state.step).toBe('ready');

  // Si se cancela la instalación, no hace falta descargarla otra vez
  await advance();
  expect(mockInstall.downloadRelease).toHaveBeenCalledTimes(1);
  expect(mockInstall.openInstaller).toHaveBeenCalledTimes(2);
});

it('si falla la conexión se puede volver a intentar', async () => {
  mockLatest = async () => Promise.reject(new Error('sin red'));
  await open();
  expect(updates.state.step).toBe('checkFailed');
  mockLatest = async () => release;
  await advance();
  // Lo ha pedido la persona: ya lo ve en la pantalla
  expect(alert).not.toHaveBeenCalled();
  mockInstall.downloadRelease.mockRejectedValueOnce(new Error('cortada'));
  await advance();
  expect(updates.state.step).toBe('downloadFailed');
  await advance();
  expect(updates.state.step).toBe('ready');
});

it('no ofrece la versión que ya se tiene', async () => {
  mockLatest = async () => ({ ...release, version: '1.0.0' });
  await open();
  expect(updates.state.step).toBe('latest');
  expect(alert).not.toHaveBeenCalled();
});
