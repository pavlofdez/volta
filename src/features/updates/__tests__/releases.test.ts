import {
  fetchLatestRelease,
  formatSize,
  isNewer,
  parseRelease,
  REPOSITORY,
} from '@/features/updates/releases';

const url = `https://github.com/${REPOSITORY}/releases/download/v1.2.0/volta.apk`;
const release = (changes: object = {}) => ({
  tag_name: 'v1.2.0',
  assets: [
    { browser_download_url: url.replace('.apk', '.txt'), size: 10 },
    { browser_download_url: url, size: 95_000_000 },
  ],
  ...changes,
});

it('compara las versiones por números, no por letras', () => {
  expect(isNewer('1.10.0', '1.9.3')).toBe(true);
  expect(isNewer('v2.0.0', '1.99.99')).toBe(true);
  expect(isNewer('1.0.0', '1.0.0')).toBe(false);
  expect(isNewer('1.0.0', '1.0.1')).toBe(false);
  expect(isNewer('1.1.0-beta', '1.0.0')).toBe(false);
  expect(isNewer('1.1.0', '')).toBe(false);
});

it('encuentra la APK de la versión', () => {
  expect(parseRelease(release())).toEqual({ version: '1.2.0', url, size: 95_000_000 });
});

it('ignora lo que no se puede instalar o viene de otro sitio', () => {
  expect(parseRelease(null)).toBeNull();
  expect(parseRelease({ message: 'Not Found' })).toBeNull();
  expect(parseRelease(release({ tag_name: 'prueba' }))).toBeNull();
  expect(parseRelease(release({ assets: [] }))).toBeNull();
  const other = { browser_download_url: 'https://example.com/volta.apk', size: 1 };
  expect(parseRelease(release({ assets: [other, null] }))).toBeNull();
});

it('distingue que no haya versiones de que falle GitHub', async () => {
  const respond = (status: number, data: unknown) => {
    global.fetch = jest.fn(async () => ({ status, json: async () => data })) as never;
  };
  respond(200, release());
  expect((await fetchLatestRelease())?.version).toBe('1.2.0');
  respond(404, {});
  expect(await fetchLatestRelease()).toBeNull();
  respond(403, {});
  await expect(fetchLatestRelease()).rejects.toThrow('403');
});

it('enseña el tamaño en MB', () => expect(formatSize(94_600_000)).toBe('95 MB'));
