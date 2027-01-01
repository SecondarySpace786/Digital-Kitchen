/**
 * Phase 11 — Scoped IndexedDB Offline Queue & Draft Store
 *
 * Uses IndexedDB (NOT localStorage) for structured, restaurant- & user-scoped offline data.
 * Never stores passwords, auth tokens, OTPs, card details, API keys, or private complaints.
 */

export type SyncStatus =
  | "SAVED_LOCAL"
  | "PENDING_SYNC"
  | "SYNCING"
  | "SYNCED"
  | "REQUIRES_REVIEW"
  | "SYNC_FAILED";

export type OfflineOperationType =
  | "POS_ORDER_DRAFT"
  | "OFFLINE_ORDER"
  | "PROVISIONAL_CASH";

export interface OfflineRecord {
  operationId: string;
  localReference: string;
  permanentOrderNumber?: string;
  restaurantId: string;
  userId: string;
  type: OfflineOperationType;
  status: SyncStatus;
  payload: Record<string, unknown>;
  createdAt: string;
  syncedAt?: string;
  retryCount: number;
  lastError?: string;
}

const DB_NAME = "tableos_offline_v1";
const DB_VERSION = 1;
const STORE_NAME = "queue";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable in this environment."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "operationId" });
        store.createIndex("by_restaurant", "restaurantId", { unique: false });
        store.createIndex("by_status", "status", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open offline database."));
  });
}

export async function putOfflineRecord(record: OfflineRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save offline record."));
  });
}

export async function listOfflineRecords(scope: {
  restaurantId?: string;
  userId?: string;
}): Promise<OfflineRecord[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as OfflineRecord[]) ?? [];
        resolve(
          rows
            .filter((r) => {
              if (scope.restaurantId && r.restaurantId !== scope.restaurantId) return false;
              if (scope.userId && r.userId !== scope.userId) return false;
              return true;
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearSyncedOfflineRecords(restaurantId: string): Promise<number> {
  const db = await openDb();
  const records = await listOfflineRecords({ restaurantId });
  const toDelete = records.filter((r) => r.status === "SYNCED");
  if (toDelete.length === 0) return 0;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const r of toDelete) {
      store.delete(r.operationId);
    }
    tx.oncomplete = () => resolve(toDelete.length);
    tx.onerror = () => reject(tx.error);
  });
}
