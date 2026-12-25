/**
 * Runs `task` one at a time. Calls made while it runs share a single follow-up run,
 * so an older response can never overwrite a newer one.
 */
export function coalesce(task: () => unknown) {
  let running: Promise<void> | null = null;
  let queued: Promise<void> | null = null;

  const start = (): Promise<void> => {
    running = (async () => {
      try {
        await task();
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
