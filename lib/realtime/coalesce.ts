const settled = (task: () => unknown, timeoutMs: number) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The load took too long.")), timeoutMs);
    Promise.resolve()
      .then(task)
      .then(() => resolve(), reject)
      .finally(() => clearTimeout(timer));
  });

/**
 * Runs `task` one at a time. Calls made while it runs share a single follow-up run,
 * so an older response can never overwrite a newer one. A run that hangs is given up after
 * `timeoutMs`, otherwise one lost request would keep a screen from ever updating again.
 */
export function coalesce(task: () => unknown, timeoutMs = 20_000) {
  let running: Promise<void> | null = null;
  let queued: Promise<void> | null = null;

  const start = (): Promise<void> => {
    running = (async () => {
      try {
        await settled(task, timeoutMs);
      } finally {
        running = null;
      }
    })();
    return running;
  };

  return (): Promise<void> => {
    if (!running) return start();
    queued ??= running
      .catch(() => {})
      .then(() => {
        queued = null;
        return start();
      });
    return queued;
  };
}
