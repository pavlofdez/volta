// Turno para comprobar contraseñas: cada una ocupa un núcleo y 32 MB durante unas décimas de segundo.

// Dos a la vez, porque Node solo tiene cuatro hilos para esto y los demás tienen que poder usarse.
// La espera máxima tiene que quedar lejos de los 20 segundos que aguanta la app.
const MAX_RUNNING = 2;
const MAX_WAITING = 20;

interface Waiting {
  network: string;
  /** `false` si ha perdido el sitio. */
  resolve: (admitted: boolean) => void;
}

const randomOf = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * Quita a uno de la red que más sitio ocupa, para que nadie llene la cola desde una sola. Entre redes
 * iguales se elige al azar: así, quien acaba de llegar siempre tiene alguna posibilidad.
 */
function dropOne(waiting: Waiting[]) {
  const sizes = new Map<string, number>();
  for (const { network } of waiting) sizes.set(network, (sizes.get(network) ?? 0) + 1);
  const most = Math.max(...sizes.values());
  const network = randomOf([...sizes.keys()].filter((key) => sizes.get(key) === most));
  const dropped = randomOf(waiting.filter((entry) => entry.network === network));
  waiting.splice(waiting.indexOf(dropped), 1);
  dropped.resolve(false);
}

export function createLoginQueue() {
  let running = 0;
  // Los conocidos tienen su propia fila y pasan antes: los demás no les pueden quitar el sitio
  const known: Waiting[] = [];
  const others: Waiting[] = [];

  /** Ejecuta `task` cuando le toque. Devuelve `null`, sin ejecutarla, si se queda sin sitio. */
  return async function run<T>(
    task: () => Promise<T>,
    from: { network: string; known: boolean },
  ): Promise<T | null> {
    if (running < MAX_RUNNING) {
      running += 1;
    } else {
      const waiting = from.known ? known : others;
      // Quien termina cede su sitio, así que `running` no cambia
      const admitted = await new Promise<boolean>((resolve) => {
        waiting.push({ network: from.network, resolve });
        if (waiting.length > MAX_WAITING) dropOne(waiting);
      });
      if (!admitted) return null;
    }
    try {
      return await task();
    } finally {
      const next = known.shift() ?? others.shift();
      if (next) next.resolve(true);
      else running -= 1;
    }
  };
}

export type LoginQueue = ReturnType<typeof createLoginQueue>;
