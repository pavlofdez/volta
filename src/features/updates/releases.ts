// Versiones publicadas de la app, en las releases de GitHub.
export const REPOSITORY = 'pavlofdez/volta';

const TIMEOUT_MS = 15_000;

export interface Release {
  version: string;
  /** Dirección de la APK. */
  url: string;
  /** Tamaño de la APK, en bytes. */
  size: number;
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** «1.10.0» es más nueva que «1.9.3». Si alguna no se entiende, no lo es. */
export function isNewer(version: string, than: string): boolean {
  const [a, b] = [VERSION.exec(version), VERSION.exec(than)];
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) {
    if (Number(a[i]) !== Number(b[i])) return Number(a[i]) > Number(b[i]);
  }
  return false;
}

/** Lo que interesa de la respuesta de GitHub, o `null` si no trae una APK que se pueda instalar. */
export function parseRelease(data: unknown): Release | null {
  const { tag_name: tag, assets } = (data ?? {}) as { tag_name?: unknown; assets?: unknown };
  if (typeof tag !== 'string' || !VERSION.test(tag) || !Array.isArray(assets)) return null;
  for (const asset of assets as { browser_download_url?: unknown; size?: unknown }[]) {
    const { browser_download_url: url, size } = asset ?? {};
    if (
      typeof url === 'string' &&
      url.startsWith(`https://github.com/${REPOSITORY}/releases/download/`) &&
      url.endsWith('.apk') &&
      typeof size === 'number'
    ) {
      return { version: tag.replace(/^v/, ''), url, size };
    }
  }
  return null;
}

/** La última versión publicada, o `null` si no hay ninguna. */
export async function fetchLatestRelease(): Promise<Release | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (response.status === 404) return null;
    if (response.status !== 200) throw new Error(`GitHub ha respondido ${response.status}`);
    return parseRelease(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

export const formatSize = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1e6))} MB`;
