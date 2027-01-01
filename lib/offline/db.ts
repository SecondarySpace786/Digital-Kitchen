/** The browser database for everything a till needs without a connection. */
const NAME = "tableos-offline";
const VERSION = 1;
const STORES = { sales: "id", drafts: "id", till: "key" } as const;
type Store = keyof typeof STORES;

export class StorageFailed extends Error {
  constructor(readonly reason: "FULL" | "BLOCKED" | "FAILED", cause?: unknown) {
    super(
      reason === "FULL" ? "This device is out of storage space. Free some space, then try again."
      : reason === "BLOCKED" ? "TableOS is open in another tab with an older version. Close that tab, then try again."
      : "This browser could not save the data. Private windows and strict settings can cause this.",
      { cause },
    );
  }
}

const explain = (error: unknown) => (error instanceof StorageFailed ? error : new StorageFailed((error as DOMException | null)?.name === "QuotaExceededError" ? "FULL" : "FAILED", error));

let opening: Promise<IDBDatabase> | null = null;

function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const [store, keyPath] of Object.entries(STORES)) if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store, { keyPath });
    };
    request.onblocked = () => reject(new StorageFailed("BLOCKED"));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      // A newer version in another tab must be able to upgrade, so this tab lets go.
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
  }).catch((error) => { opening = null; throw explain(error); });
  return opening;
}

/** Runs `work` in one transaction. It resolves only once the data is on disk, so "saved" is always true. */
async function transact<T>(store: Store, mode: IDBTransactionMode, work: (table: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    try {
      const tx = db.transaction(store, mode, { durability: mode === "readwrite" ? "strict" : "default" });
      const request = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(request ? request.result : (undefined as T));
      tx.onabort = () => reject(explain(tx.error));
      tx.onerror = () => reject(explain(tx.error));
    } catch (error) {
      if ((error as DOMException).name === "InvalidStateError") opening = null;
      reject(explain(error));
    }
  });
}

export const readAll = (store: Store) => transact<unknown[]>(store, "readonly", (table) => table.getAll());
export const readOne = (store: Store, key: string) => transact<unknown>(store, "readonly", (table) => table.get(key));
export const putAll = (store: Store, rows: object[]) => transact<void>(store, "readwrite", (table) => { for (const row of rows) table.put(row); });
export const removeAll = (store: Store, keys: string[]) => transact<void>(store, "readwrite", (table) => { for (const key of keys) table.delete(key); });

/** Reads and writes one row in the same transaction, so two tabs cannot overwrite each other's change. */
export async function change<T>(store: Store, key: string, next: (row: T) => T | null): Promise<T | null> {
  let saved: T | null = null;
  await transact<void>(store, "readwrite", (table) => {
    const read = table.get(key);
    read.onsuccess = () => {
      if (read.result === undefined) return;
      saved = next(read.result as T);
      if (saved) table.put(saved);
    };
  });
  return saved;
}

/** Asks the browser not to clear this data when the disk fills up. It may refuse. */
export async function keepStorage() {
  const storage = navigator.storage;
  if (!storage?.persist) return false;
  return (await storage.persisted()) || storage.persist();
}

export async function storageUse() {
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  return { used: estimate?.usage ?? null, limit: estimate?.quota ?? null, kept: (await navigator.storage?.persisted?.().catch(() => false)) ?? false };
}
