// Límite de intentos de entrar, en memoria: al reiniciar el servidor se olvida.
import { originOf } from './origin.ts';

const WINDOW_MS = 15 * 60 * 1000;
/** Ocupa unas decenas de MB como mucho. */
const MAX_KEYS = 100_000;
// Por persona y origen; y por origen, para quien prueba muchos nombres
const LIMITS = { pair: 10, ip: 50 };
// Por persona no se bloquea: cualquiera podría dejar fuera a otro fallando a propósito. A partir de
// `free` fallos cada intento espera un poco más. La app deja de esperar respuesta a los 20 segundos.
const WAIT = { free: 20, stepMs: 100, maxMs: 5000 };

export function createLoginLimiter(now: () => number = Date.now) {
  // Los usados hace menos van al final
  const failures = new Map<string, { count: number; until: number }>();

  const keysOf = (ip: string, username: string) => {
    const origin = originOf(ip);
    const name = username.trim().toLowerCase().slice(0, 50);
    return { pair: `pair/${origin}/${name}`, ip: `ip/${origin}`, user: `user/${name}` };
  };
  const countOf = (key: string) => {
    const entry = failures.get(key);
    return entry && entry.until > now() ? entry.count : 0;
  };
  const discount = (keys: string[]) => {
    for (const key of keys) {
      const entry = failures.get(key);
      if (entry && entry.count > 0) entry.count -= 1;
    }
  };

  return {
    isBlocked(ip: string, username: string): boolean {
      const keys = keysOf(ip, username);
      return countOf(keys.pair) >= LIMITS.pair || countOf(keys.ip) >= LIMITS.ip;
    },
    /** Lo que hay que esperar antes de comprobar la contraseña, por los fallos de esa persona. */
    waitMs(ip: string, username: string): number {
      const excess = countOf(keysOf(ip, username).user) - WAIT.free;
      return Math.min(Math.max(excess, 0) * WAIT.stepMs, WAIT.maxMs);
    },
    /** Se apunta antes de comprobar la contraseña, para que no sirva lanzar muchos a la vez. */
    addAttempt(ip: string, username: string) {
      for (const key of Object.values(keysOf(ip, username))) {
        const count = countOf(key);
        const until = count > 0 ? failures.get(key)!.until : now() + WINDOW_MS;
        failures.delete(key);
        failures.set(key, { count: count + 1, until });
      }
      for (const key of failures.keys()) {
        if (failures.size <= MAX_KEYS) break;
        failures.delete(key);
      }
    },
    /** Ha entrado: no cuenta como fallo. */
    removeAttempt(ip: string, username: string) {
      discount(Object.values(keysOf(ip, username)));
    },
    /**
     * No se ha llegado a comprobar la contraseña: no cuenta contra la persona, pero sí contra el
     * origen. Si no, quien llena la cola podría insistir sin límite.
     */
    forgiveUser(ip: string, username: string) {
      const { pair, user } = keysOf(ip, username);
      discount([pair, user]);
    },
  };
}

export type LoginLimiter = ReturnType<typeof createLoginLimiter>;
