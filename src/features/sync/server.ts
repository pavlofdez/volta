// Peticiones al servidor de Volta (carpeta `server/`; las rutas están en server/src/api.ts).
import type { Remote, SyncItem } from '@/features/sync/syncOnce';

/** Versión de la API que entiende esta app. */
const API_VERSION = 1;
const TIMEOUT_MS = 20_000;

/** `code` viene del servidor o es uno de los de aquí: `offline`, `not_volta`... */
export class ServerError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface Session {
  url: string;
  /** Identificador del usuario: único aunque se repita el nombre en otro servidor. */
  id: string;
  username: string;
  token: string;
}

// Redes de casa y VPN
const PRIVATE_IP =
  /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.[\d.]+$/;
// Sin puntos tiene que empezar por letra: una IPv6 o un número pueden ser direcciones públicas
const PRIVATE_NAME = /^[a-z][a-z0-9-]*$|\.(local|lan|home|internal)$/i;
const isPrivate = (host: string) => PRIVATE_IP.test(host) || PRIVATE_NAME.test(host);

/**
 * Sin HTTPS cualquiera podría leer la contraseña. En casa tampoco vale: en otra wifi, esa misma
 * dirección es el aparato de otra persona. Solo se admite en desarrollo, para hacer pruebas.
 */
function checkEncrypted({ protocol, hostname }: URL) {
  if (protocol !== 'https:' && !(__DEV__ && isPrivate(hostname))) {
    throw new ServerError('https_required');
  }
}

/** «volta.midominio.com» -> «https://volta.midominio.com». */
export function parseServerUrl(text: string): string {
  const typed = text.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new ServerError('invalid_url');
  }
  if (!url.hostname || /\s/.test(typed)) throw new ServerError('invalid_url');
  checkEncrypted(url);
  return `${url.protocol}//${url.host}`;
}

export const hostOf = (url: string): string => url.replace(/^https?:\/\//, '');

async function request(
  url: string,
  path: string,
  { body, token, signal }: { body?: unknown; token?: string; signal?: AbortSignal } = {},
): Promise<unknown> {
  // La dirección puede venir de una sesión guardada
  checkEncrypted(new URL(url));
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status: number;
  let text: string;
  try {
    const response = await fetch(`${url}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token !== undefined && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    status = response.status;
    text = await response.text();
  } catch {
    throw new ServerError('offline');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Una página web en vez de la API: otro servicio, o un error del proxy
    throw new ServerError(status >= 500 ? 'offline' : 'not_volta');
  }
  if (status >= 200 && status < 300) return data;
  const code = (data as { error?: unknown } | null)?.error;
  throw new ServerError(typeof code === 'string' ? code : 'unknown');
}

/** Comprueba que en esa dirección hay un Volta con el que esta app se entiende. */
export async function checkServer(url: string): Promise<void> {
  const info = (await request(url, '/api/info').catch((error: ServerError) => {
    throw error.code === 'offline' ? error : new ServerError('not_volta');
  })) as { app?: unknown; api?: unknown } | null;
  if (info?.app !== 'volta' || typeof info.api !== 'number') {
    throw new ServerError('not_volta');
  }
  if (info.api > API_VERSION) throw new ServerError('app_outdated');
  if (info.api < API_VERSION) throw new ServerError('server_outdated');
}

async function openSession(
  url: string,
  path: string,
  body: object,
  token?: string,
): Promise<Session> {
  const data = (await request(url, path, { body, token })) as Omit<Session, 'url'>;
  return { url, id: data.id, username: data.username, token: data.token };
}

export const login = (url: string, username: string, password: string) =>
  openSession(url, '/api/login', { username, password });

export const register = (url: string, code: string, username: string, password: string) =>
  openSession(url, '/api/register', { code, username, password });

/** Cierra la sesión en los demás móviles y devuelve la nueva de este. */
export const changePassword = ({ url, token }: Session, current: string, next: string) =>
  openSession(url, '/api/password', { current, next }, token);

export async function logout({ url, token }: Pick<Session, 'url' | 'token'>): Promise<void> {
  await request(url, '/api/logout', { body: {}, token });
}

export async function deleteAccount({ url, token }: Session, password: string): Promise<void> {
  await request(url, '/api/delete-account', { body: { password }, token });
}

export const remoteOf = ({ url, token }: Session, signal?: AbortSignal): Remote => ({
  push: async (items) => {
    await request(url, '/api/items', { body: { items }, token, signal });
  },
  pull: async () =>
    ((await request(url, '/api/items', { token, signal })) as { items: SyncItem[] }).items,
});
