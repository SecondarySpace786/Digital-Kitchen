/** Longer than any normal answer. A request lost with the old Wi-Fi network must not hold up the next one. */
export const LOAD_TIMEOUT_MS = 15_000;

/** A background load that did not work. The screen keeps its last data and the load is tried again. */
export class LoadFailed extends Error {}

/** Loads fresh JSON for a live screen, or throws so that the load is repeated. */
export async function loadJson<T>(url: string): Promise<T> {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    if (response.ok) return (await response.json()) as T;
  } catch {
    // Offline, too slow or cut off: the same to the caller as a server fault.
  }
  throw new LoadFailed("Could not load the latest data.");
}
