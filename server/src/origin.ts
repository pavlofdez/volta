// De dónde viene cada petición, para repartir los intentos de entrar.
import { isIPv6 } from 'node:net';

const DAY = 24 * 60 * 60 * 1000;
const KNOWN_DAYS = 30;
const MAX_KNOWN = 10_000;

/** IPv4 tal como la da Node cuando escucha también en IPv6. */
const clean = (ip: string) => ip.replace(/^::ffff:(?=\d+\.)/i, '');

/** Los primeros `size` grupos de una IPv6. */
function prefixOf(address: string, size: number): string {
  const [head, tail] = address.split('%')[0].split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const last = tail ? tail.split(':') : [];
    // Una IPv4 al final ocupa dos grupos
    const used = groups.length + last.length + (tail.includes('.') ? 1 : 0);
    groups.push(...Array<string>(8 - used).fill('0'), ...last);
  }
  const prefix = groups.slice(0, size).map((group) => parseInt(group, 16).toString(16));
  return `${prefix.join(':')}::/${size * 16}`;
}

/** Una conexión IPv6 suele tener una red /64 entera, así que toda ella cuenta como un origen. */
export function originOf(ip: string): string {
  const address = clean(ip);
  return isIPv6(address) ? prefixOf(address, 4) : address.slice(0, 50);
}

/** Red más amplia, que una sola persona puede tener entera: /48 en IPv6 y /24 en IPv4. */
export function networkOf(ip: string): string {
  const address = clean(ip);
  if (isIPv6(address)) return prefixOf(address, 3);
  return address.slice(0, 50).replace(/^(\d+\.\d+\.\d+)\.\d+$/, '$1.0/24');
}

/**
 * Orígenes desde los que alguien ha usado su cuenta hace poco. Están en memoria: al reiniciar el
 * servidor se recuperan en cuanto un móvil sincroniza.
 */
export function createKnownOrigins(now: () => number = Date.now) {
  // Los usados hace menos van al final
  const seen = new Map<string, number>();
  return {
    add(ip: string) {
      const origin = originOf(ip);
      seen.delete(origin);
      seen.set(origin, now());
      if (seen.size > MAX_KNOWN) seen.delete(seen.keys().next().value!);
    },
    has: (ip: string): boolean => (seen.get(originOf(ip)) ?? -Infinity) > now() - KNOWN_DAYS * DAY,
  };
}
