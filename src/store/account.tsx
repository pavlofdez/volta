// Conexión (opcional) con un servidor y sincronización automática: al abrir la app, al volver a ella y
// poco después de cada cambio.
import * as SecureStore from 'expo-secure-store';
import { useSQLiteContext } from 'expo-sqlite';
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
import { Alert, AppState } from 'react-native';

import { logoutEventually, sendPendingLogouts } from '@/features/sync/pendingLogouts';
import { createSyncRunner } from '@/features/sync/runner';
import * as server from '@/features/sync/server';
import { clearLocal, markAllPending, syncOnce } from '@/features/sync/syncOnce';
import { useCountryStatuses, useReloadCountryStatuses } from '@/store/countryStatus';
import { useTrips } from '@/store/trips';

/** Va cifrada, en el almacén seguro del móvil. */
const SESSION_KEY = 'server-session';
/** Último servidor usado, para no tener que volver a escribirlo. */
const URL_KEY = 'server-url';
/** Cuenta a la que pertenecen los datos del móvil. Se conserva al cerrar sesión. */
const OWNER_KEY = 'sync-owner';
const SYNC_DELAY_MS = 2000;

interface AccountContextValue {
  session: server.Session | null;
  lastUrl: string;
  /** El servidor ha cerrado la sesión, por ejemplo al cambiar la contraseña en otro móvil. */
  expired: boolean;
  syncing: boolean;
  lastSync: Date | null;
  syncFailed: boolean;
  sync: () => Promise<void>;
  login: (url: string, username: string, password: string) => Promise<void>;
  register: (url: string, code: string, username: string, password: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  logout: () => void;
  /** Borra la cuenta y lo que hay en ella. Lo del móvil se queda. */
  deleteAccount: (password: string) => Promise<void>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

function savedSession(): server.Session | null {
  try {
    const saved = SecureStore.getItem(SESSION_KEY);
    return saved ? (JSON.parse(saved) as server.Session) : null;
  } catch (error) {
    // Si Android ya no puede descifrarla, basta con volver a entrar
    console.warn('[account] no se pudo leer la sesión', error);
    return null;
  }
}

const warnLogout = (error: unknown) =>
  console.warn('[account] no se pudo cerrar la sesión en el servidor', error);

const askAboutOtherAccount = () =>
  new Promise<'merge' | 'replace' | 'cancel'>((resolve) =>
    Alert.alert(
      'Este móvil tiene datos de otra cuenta',
      '¿Quieres añadirlos a la cuenta con la que has entrado, o quitarlos del móvil y usar solo los de esta cuenta?',
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve('cancel') },
        { text: 'Quitarlos', style: 'destructive', onPress: () => resolve('replace') },
        { text: 'Añadirlos', onPress: () => resolve('merge') },
      ],
    ),
  );

export function AccountProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const statuses = useCountryStatuses();
  const reloadStatuses = useReloadCountryStatuses();
  const { trips, reloadTrips } = useTrips();
  const [session, setSession] = useState(savedSession);
  const [lastUrl, setLastUrl] = useState(() => Storage.getItemSync(URL_KEY) ?? '');
  const [expired, setExpired] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncFailed, setSyncFailed] = useState(false);
  const [runner] = useState(createSyncRunner);
  // La sesión abierta en este momento, para lo que sigue en marcha desde una anterior
  const latest = useRef(session);

  const openSession = useCallback(
    (next: server.Session) => {
      SecureStore.setItem(SESSION_KEY, JSON.stringify(next));
      Storage.setItemSync(URL_KEY, next.url);
      latest.current = next;
      void runner.cancel();
      setLastUrl(next.url);
      setExpired(false);
      setSession(next);
    },
    [runner],
  );
  const closeSession = useCallback(() => {
    latest.current = null;
    void runner.cancel();
    SecureStore.deleteItemAsync(SESSION_KEY).catch((error: unknown) =>
      console.error('[account] no se pudo borrar la sesión', error),
    );
    setLastSync(null);
    setSyncFailed(false);
    setSession(null);
  }, [runner]);

  const logout = useCallback(() => {
    // Sin conexión también se puede salir: se avisará al servidor más tarde
    if (session) logoutEventually(session).catch(warnLogout);
    closeSession();
  }, [closeSession, session]);

  const sync = useCallback(async () => {
    const isReady = () =>
      session !== null &&
      latest.current?.token === session.token &&
      Storage.getItemSync(OWNER_KEY) === session.id;
    if (!session || !isReady()) return;
    await runner.run(async (signal) => {
      // Puede haber esperado a que acabara otra, y mientras tanto haber cambiado la sesión
      if (!isReady()) return;
      setSyncing(true);
      try {
        if (await syncOnce(db, server.remoteOf(session, signal), signal)) {
          await Promise.all([reloadStatuses(), reloadTrips()]);
        }
        if (signal.aborted) return;
        setLastSync(new Date());
        setSyncFailed(false);
      } catch (error) {
        // Se ha cerrado o cambiado la sesión: lo que haya pasado ya no importa
        if (signal.aborted) return;
        if (error instanceof server.ServerError && error.code === 'signed_out') {
          closeSession();
          setExpired(true);
          return;
        }
        // Lo normal es que no haya conexión; se reintenta con el próximo cambio o al volver a la app
        console.warn('[sync] no se pudo sincronizar', error);
        setSyncFailed(true);
      } finally {
        setSyncing(false);
      }
    });
  }, [closeSession, db, reloadStatuses, reloadTrips, runner, session]);

  // Al entrar: decidir qué pasa con lo que ya hay en el móvil
  useEffect(() => {
    if (!session) return;
    const adopt = async () => {
      const owner = Storage.getItemSync(OWNER_KEY);
      if (owner === session.id) return;
      const choice = owner ? await askAboutOtherAccount() : 'merge';
      if (choice === 'cancel') return logout();
      // La sincronización de la cuenta anterior tiene que soltar la base de datos antes de tocarla
      await runner.cancel();
      const isCurrent = () => latest.current?.token === session.token;
      if (!isCurrent()) return;
      if (choice === 'replace') {
        await clearLocal(db);
        await Promise.all([reloadStatuses(), reloadTrips()]);
      } else {
        await markAllPending(db);
      }
      if (!isCurrent()) return;
      Storage.setItemSync(OWNER_KEY, session.id);
      await sync();
    };
    adopt().catch((error: unknown) => console.error('[sync] fallo al preparar la cuenta', error));
  }, [db, logout, reloadStatuses, reloadTrips, runner, session, sync]);

  // `statuses` y `trips` están para que se repita con cada cambio
  useEffect(() => {
    const timer = setTimeout(sync, SYNC_DELAY_MS);
    return () => clearTimeout(timer);
  }, [statuses, trips, sync]);

  useEffect(() => {
    sendPendingLogouts().catch(warnLogout);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      sync();
      sendPendingLogouts().catch(warnLogout);
    });
    return () => subscription.remove();
  }, [sync]);

  const value = useMemo<AccountContextValue>(
    () => ({
      session,
      lastUrl,
      expired,
      syncing,
      lastSync,
      syncFailed,
      sync,
      login: async (...args) => openSession(await server.login(...args)),
      register: async (...args) => openSession(await server.register(...args)),
      changePassword: async (current, next) => {
        if (session) openSession(await server.changePassword(session, current, next));
      },
      logout,
      deleteAccount: async (password) => {
        if (!session) return;
        await server.deleteAccount(session, password);
        Storage.removeItemSync(OWNER_KEY);
        closeSession();
      },
    }),
    [
      session,
      lastUrl,
      expired,
      syncing,
      lastSync,
      syncFailed,
      sync,
      logout,
      openSession,
      closeSession,
    ],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const context = useContext(AccountContext);
  if (!context) throw new Error('useAccount requiere <AccountProvider>');
  return context;
}
