import { checkServer, login, parseServerUrl, remoteOf } from '../server';

const respond = (status: number, body: string) => {
  global.fetch = jest.fn(async () => ({ status, text: async () => body })) as never;
};
const code = async (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: { code: string }) => error.code,
  );

/** Como en la app normal, que no es de desarrollo. */
const inNormalApp = async (task: () => unknown) => {
  const scope = globalThis as unknown as { __DEV__: boolean };
  scope.__DEV__ = false;
  try {
    await task();
  } finally {
    scope.__DEV__ = true;
  }
};

describe('parseServerUrl', () => {
  it('completa y limpia la dirección', () => {
    expect(parseServerUrl(' volta.ejemplo.com ')).toBe('https://volta.ejemplo.com');
    expect(parseServerUrl('https://volta.ejemplo.com/api/')).toBe('https://volta.ejemplo.com');
  });

  it('en desarrollo admite HTTP, pero solo en casa', () => {
    for (const url of ['http://192.168.1.20:8080', 'http://nas:8080', 'http://volta.local']) {
      expect(parseServerUrl(url)).toBe(url);
    }
    // Direcciones públicas sin puntos: IPv6, y 8.8.8.8 escrita como un número
    for (const url of ['http://[2001:db8::1]:8080', 'http://134744072', 'http://0x08080808']) {
      expect(() => parseServerUrl(url)).toThrow('https_required');
    }
  });

  it('en la app normal exige HTTPS también en casa', () =>
    inNormalApp(() => {
      for (const url of ['http://192.168.1.20:8080', 'http://nas', 'http://volta.local']) {
        expect(() => parseServerUrl(url)).toThrow('https_required');
      }
      expect(parseServerUrl('192.168.1.20')).toBe('https://192.168.1.20');
    }));

  it('exige HTTPS fuera de casa', () => {
    for (const url of ['http://volta.ejemplo.com', 'http://8.8.8.8', 'http://10.ejemplo.com']) {
      expect(() => parseServerUrl(url)).toThrow('https_required');
    }
  });

  it('rechaza lo que no es una dirección', () => {
    for (const url of ['', 'mi servidor', 'https://']) {
      expect(() => parseServerUrl(url)).toThrow('invalid_url');
    }
  });
});

it('comprueba que hay un Volta compatible', async () => {
  const check = (status: number, body: string) => {
    respond(status, body);
    return code(checkServer('https://x'));
  };
  expect(await check(200, '{"app":"volta","api":1}')).toBe('ok');
  expect(await check(200, '{"app":"volta","api":2}')).toBe('app_outdated');
  expect(await check(200, '<html></html>')).toBe('not_volta');
  expect(await check(404, '{"error":"not_found"}')).toBe('not_volta');
  expect(await check(502, '<html>Bad gateway</html>')).toBe('offline');
});

it('distingue los errores del servidor de la falta de conexión', async () => {
  respond(401, '{"error":"wrong_credentials"}');
  expect(await code(login('https://x', 'ana', 'x'))).toBe('wrong_credentials');
  global.fetch = jest.fn(() => Promise.reject(new TypeError('Network request failed'))) as never;
  expect(await code(login('https://x', 'ana', 'x'))).toBe('offline');
});

it('la app normal no envía por HTTP una sesión que ya estuviera guardada', () =>
  inNormalApp(async () => {
    respond(200, '{"items":[]}');
    const session = { url: 'http://192.168.1.20:8080', id: '1', username: 'ana', token: 'secreto' };
    expect(await code(remoteOf(session).pull())).toBe('https_required');
    expect(fetch).not.toHaveBeenCalled();
  }));

it('envía los cambios con la sesión', async () => {
  respond(204, '');
  const session = { url: 'https://x', id: '1', username: 'ana', token: 'secreto' };
  await remoteOf(session).push([{ kind: 'place', id: 'ESP', data: null, updated_at: 1 }]);
  expect(fetch).toHaveBeenCalledWith(
    'https://x/api/items',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer secreto' }),
      body: '{"items":[{"kind":"place","id":"ESP","data":null,"updated_at":1}]}',
    }),
  );
});
