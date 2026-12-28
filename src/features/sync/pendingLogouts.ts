// Sesiones cerradas en el móvil que quizá siguen abiertas en el servidor, porque no había conexión.
import * as SecureStore from 'expo-secure-store';

import { logout, ServerError, type Session } from '@/features/sync/server';

type PendingLogout = Pick<Session, 'url' | 'token'>;

const KEY = 'pending-logouts';
/** Por si algún servidor ya no existe: que la lista no crezca sin fin. */
const MAX_PENDING = 10;

function read(): PendingLogout[] {
  try {
    return JSON.parse(SecureStore.getItem(KEY) ?? '[]') as PendingLogout[];
  } catch (error) {
    console.warn('[account] no se pudieron leer los cierres de sesión pendientes', error);
    return [];
  }
}

const write = (pending: PendingLogout[]) =>
  SecureStore.setItem(KEY, JSON.stringify(pending.slice(-MAX_PENDING)));

/** Avisa a los servidores pendientes. Los que no respondan se quedan para la próxima vez. */
export async function sendPendingLogouts(): Promise<void> {
  await Promise.all(
    read().map(async (session) => {
      try {
        await logout(session);
      } catch (error) {
        // Si el servidor ya la había cerrado, tampoco queda nada que hacer
        if (!(error instanceof ServerError && error.code === 'signed_out')) return;
      }
      // Se vuelve a leer: mientras tanto puede haber cambiado
      write(read().filter(({ token }) => token !== session.token));
    }),
  );
}

/** Cierra la sesión en el servidor, ahora o cuando haya conexión. */
export async function logoutEventually({ url, token }: Session): Promise<void> {
  write([...read(), { url, token }]);
  await sendPendingLogouts();
}
