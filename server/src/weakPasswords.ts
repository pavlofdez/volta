// Contraseñas que se adivinan en pocos intentos.
import fs from 'node:fs';

const COMMON = new Set(
  fs
    .readFileSync(new URL('./common-passwords.txt', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('# ')),
);
// La lista es sobre todo inglesa
for (const word of ['contraseña', 'contrasena', 'contraseñas', 'bienvenido', 'usuario', 'volta']) {
  COMMON.add(word);
}

const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890123456789', 'qwertyuiopasdfghjklzxcvbnm'];
const SEQUENCES = [...ROWS, ...ROWS.map((row) => [...row].reverse().join(''))];

/** A partir de este tamaño, no se admite el usuario en ninguna parte: antes sale en otras palabras. */
const LONG_USERNAME = 5;
/** Lo que se le suele añadir a una palabra: un año, un signo... */
const SHORT_EXTRA = 6;

export function isWeakPassword(password: string, username: string): boolean {
  const text = password.normalize('NFKC').toLowerCase().trim();
  const user = username.toLowerCase();
  if (COMMON.has(text)) return true;
  if (user.length >= LONG_USERNAME && text.includes(user)) return true;
  if (/^(.{1,5})\1+$/u.test(text)) return true;
  if (SEQUENCES.some((sequence) => sequence.includes(text))) return true;

  // Una sola palabra conocida con números o signos alrededor: «Password2026!»
  const word = text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  if (!COMMON.has(word) && word !== user) return false;
  const extra = text.replace(word, '');
  return extra.length <= SHORT_EXTRA || COMMON.has(extra);
}
