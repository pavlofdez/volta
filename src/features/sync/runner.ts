// Turno para sincronizar: nunca hay dos sincronizaciones a la vez, y se pueden cancelar.

interface Run {
  controller: AbortController;
  /** Se ha pedido otra mientras tanto: al acabar se repite. */
  again: boolean;
  done: Promise<void>;
}

export function createSyncRunner() {
  let current: Run | null = null;

  return {
    /** Ejecuta `task`, o pide que se repita la que ya está en marcha. */
    async run(task: (signal: AbortSignal) => Promise<void>): Promise<void> {
      while (current) {
        if (!current.controller.signal.aborted) {
          current.again = true;
          return;
        }
        // La cancelada es de otra sesión, así que no sirve: se espera a que suelte la base de datos
        await current.done;
      }
      let finish!: () => void;
      const done = new Promise<void>((resolve) => (finish = resolve));
      const run: Run = { controller: new AbortController(), again: false, done };
      const { signal } = run.controller;
      current = run;
      try {
        do {
          run.again = false;
          await task(signal);
        } while (run.again && !signal.aborted);
      } finally {
        current = null;
        finish();
      }
    },
    /** Cancela la que esté en marcha y espera a que deje de usar la base de datos. */
    async cancel(): Promise<void> {
      current?.controller.abort();
      await current?.done;
    },
  };
}
