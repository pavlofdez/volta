// Aviso de versiones nuevas de la app: se mira una vez al día al abrirla, y cuando se pide en Configuración.
import Constants from 'expo-constants';
import type { File } from 'expo-file-system';
import { router } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, Platform } from 'react-native';

import { clearDownloads, downloadRelease, openInstaller } from '@/features/updates/install';
import { fetchLatestRelease, formatSize, isNewer, type Release } from '@/features/updates/releases';

const CHECKED_KEY = 'update-checked-at';
/** Última versión de la que se ha avisado: de cada una se avisa una sola vez. */
const NOTIFIED_KEY = 'update-notified';
const DAY = 24 * 60 * 60 * 1000;

export type UpdateState =
  | { step: 'idle' | 'checking' | 'latest' | 'checkFailed' }
  | { step: 'available' | 'downloadFailed'; release: Release }
  | { step: 'downloading'; release: Release; progress: number }
  | { step: 'ready'; release: Release; file: File };

interface UpdatesContextValue {
  /** En iOS no se puede, y la app de desarrollo se actualiza desde el PC. */
  supported: boolean;
  version: string;
  state: UpdateState;
  /** Busca, descarga o instala, según lo que toque. */
  advance: () => void;
}

const UpdatesContext = createContext<UpdatesContextValue | null>(null);

const supported = Platform.OS === 'android' && !__DEV__;
const version = Constants.expoConfig?.version ?? '';

export function UpdatesProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UpdateState>({ step: 'idle' });
  const busy = useRef(false);

  /** Hace una sola cosa a la vez. */
  const exclusive = useCallback(async (task: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await task();
    } finally {
      busy.current = false;
    }
  }, []);

  const install = useCallback(async (release: Release, file: File) => {
    setState({ step: 'ready', release, file });
    try {
      await openInstaller(file);
    } catch (error) {
      console.warn('[updates] no se pudo abrir el instalador', error);
      setState({ step: 'downloadFailed', release });
    }
  }, []);

  const download = useCallback(
    (release: Release) =>
      exclusive(async () => {
        let shown = 0;
        setState({ step: 'downloading', release, progress: 0 });
        try {
          const file = await downloadRelease(release, (progress) => {
            // Llegan muchos avisos por segundo
            if (progress - shown < 0.01) return;
            shown = progress;
            setState({ step: 'downloading', release, progress });
          });
          await install(release, file);
        } catch (error) {
          console.warn('[updates] no se pudo descargar', error);
          setState({ step: 'downloadFailed', release });
        }
      }),
    [exclusive, install],
  );

  const check = useCallback(
    ({ notify }: { notify: boolean }) =>
      exclusive(async () => {
        setState({ step: 'checking' });
        try {
          const release = await fetchLatestRelease();
          Storage.setItemSync(CHECKED_KEY, String(Date.now()));
          const available = release !== null && isNewer(release.version, version);
          setState(available ? { step: 'available', release } : { step: 'latest' });
          if (!available || !notify) return;
          if (Storage.getItemSync(NOTIFIED_KEY) === release.version) return;
          Storage.setItemSync(NOTIFIED_KEY, release.version);
          Alert.alert(
            `Hay una versión nueva: ${release.version}`,
            `Ocupa ${formatSize(release.size)}. También puedes instalarla más tarde desde Configuración.`,
            [
              { text: 'Ahora no', style: 'cancel' },
              {
                text: 'Actualizar',
                onPress: () => {
                  router.navigate('/settings');
                  void download(release);
                },
              },
            ],
          );
        } catch (error) {
          console.warn('[updates] no se pudo comprobar', error);
          setState({ step: 'checkFailed' });
        }
      }),
    [download, exclusive],
  );

  useEffect(() => {
    if (!supported) return;
    try {
      clearDownloads();
    } catch (error) {
      console.warn('[updates] no se pudo borrar la descarga anterior', error);
    }
    const checkDaily = () => {
      const last = Number(Storage.getItemSync(CHECKED_KEY) ?? 0);
      // Si se ha atrasado el reloj, `last` queda en el futuro
      if (Math.abs(Date.now() - last) > DAY) void check({ notify: true });
    };
    checkDaily();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') checkDaily();
    });
    return () => subscription.remove();
  }, [check]);

  const advance = useCallback(() => {
    if (state.step === 'available' || state.step === 'downloadFailed') void download(state.release);
    else if (state.step === 'ready') void install(state.release, state.file);
    else void check({ notify: false });
  }, [check, download, install, state]);

  const value = useMemo(() => ({ supported, version, state, advance }), [advance, state]);
  return <UpdatesContext.Provider value={value}>{children}</UpdatesContext.Provider>;
}

export function useUpdates(): UpdatesContextValue {
  const context = useContext(UpdatesContext);
  if (!context) throw new Error('useUpdates requiere <UpdatesProvider>');
  return context;
}
