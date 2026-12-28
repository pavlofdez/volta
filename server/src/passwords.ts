// Contraseñas y códigos aleatorios, con las funciones de cifrado de Node.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Una de las configuraciones de scrypt que recomienda OWASP; usa 32 MB por contraseña
const COST = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 32;

const derive = (password: string, salt: Buffer, { N, r, p }: typeof COST) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password.normalize('NFKC'),
      salt,
      KEY_LENGTH,
      { N, r, p, maxmem: 256 * N * r },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );

/** Los parámetros se guardan con el resultado, para poder subirlos en el futuro. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return [
    'scrypt',
    COST.N,
    COST.r,
    COST.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

let decoy: Promise<string> | undefined;

/**
 * Sin `stored` (no existe el usuario) tarda lo mismo antes de fallar, para que no se pueda averiguar
 * por el tiempo de respuesta quién tiene cuenta.
 */
export async function verifyPassword(password: string, stored: string | undefined) {
  decoy ??= hashPassword(randomToken());
  const [, N, r, p, salt, key] = (stored ?? (await decoy)).split('$');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(actual, Buffer.from(key, 'base64url')) && stored !== undefined;
}

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

/** Para los códigos aleatorios basta un hash rápido: no se pueden adivinar probando. */
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('base64url');
