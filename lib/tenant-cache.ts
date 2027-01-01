import "server-only";

interface Entry {
  version: string;
  until: number;
  value: Promise<unknown>;
}

const MAX_ENTRIES = 400;
const stored = globalThis as unknown as { tableosCache?: Map<string, Entry> };
const entries = (stored.tableosCache ??= new Map());

/** Every key starts with the restaurant, so one restaurant can never be given another's data. */
const keyOf = (restaurantId: string, name: string) => {
  if (!restaurantId) throw new Error("Cached data needs a restaurant.");
  return `${restaurantId}:${name}`;
};

function remember<T>(key: string, version: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const known = entries.get(key);
  // Moved to the end, so that the entry dropped first is the one unused for longest.
  entries.delete(key);
  if (known && known.version === version && known.until > Date.now()) {
    entries.set(key, known);
    return known.value as Promise<T>;
  }
  const entry: Entry = { version, until: Date.now() + ttlMs, value: load() };
  entries.set(key, entry);
  // A failure is not remembered.
  entry.value.catch(() => entries.get(key) === entry && entries.delete(key));
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  return entry.value as Promise<T>;
}

/** For figures that may be a little old, such as "popular this month". Never for money, stock or permissions. */
export const cachedFor = <T>(restaurantId: string, name: string, ttlMs: number, load: () => Promise<T>) =>
  remember(keyOf(restaurantId, name), "", ttlMs, load);

/**
 * Data that is reused only while `version` stays the same. The version is read from the database each time,
 * so a change made on any server is seen at once. Callers must not modify the result.
 */
export const cachedWhile = async <T>(restaurantId: string, name: string, version: string, load: () => Promise<T>) =>
  remember(keyOf(restaurantId, name), version, 60 * 60_000, load);
