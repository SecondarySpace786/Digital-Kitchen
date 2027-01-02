import { change, keepStorage, putAll, readAll, removeAll } from "./db";
import { isFinished, isReadable, KEEP_FINISHED_DAYS, type LocalSale } from "./records";

const CHANNEL = "tableos-offline";
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

/** Hears about every change to the queue, also from other tabs. */
export function onQueueChange(listener: () => void) {
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => listeners.forEach((l) => l());
  }
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function queueChanged() {
  listeners.forEach((l) => l());
  channel?.postMessage("changed");
}

/** Saves the sales together or not at all. Throws when the browser could not write them. */
export async function saveSales(sales: LocalSale[]) {
  await putAll("sales", sales);
  void keepStorage().catch(() => false);
  queueChanged();
}

export async function readSales() {
  const rows = await readAll("sales");
  const sales = rows.filter(isReadable).sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  return { sales, unreadable: rows.length - sales.length };
}

/** Changes one sale. A finished sale stays as it is, whatever a slower tab wants to write. */
export async function updateSale(id: string, next: (sale: LocalSale) => LocalSale) {
  const saved = await change<LocalSale>("sales", id, (sale) => (isFinished(sale) ? null : next(sale)));
  queueChanged();
  return saved;
}

/** Takes back a sale that the Local Hub refused in the same moment. It was never confirmed to anybody. */
export async function withdrawSale(id: string) {
  const { sales } = await readSales();
  if (sales.find((s) => s.id === id)?.hub?.state !== "ASKING") return;
  await removeAll("sales", [id]);
  queueChanged();
}

/** Removes sales the server has. Anything still waiting is never touched. */
export async function clearFinished(olderThanDays = 0, now = Date.now(), inRestaurant?: string) {
  const { sales } = await readSales();
  const needed = new Set(sales.filter((s) => !isFinished(s)).map((s) => s.dependsOn));
  const old = sales.filter((s) => isFinished(s) && !needed.has(s.id) && (!inRestaurant || s.restaurantId === inRestaurant) && now - Date.parse(s.syncedAt ?? s.takenAt) >= olderThanDays * 86_400_000);
  if (!old.length) return 0;
  await removeAll("sales", old.map((s) => s.id));
  queueChanged();
  return old.length;
}

export const clearOld = () => clearFinished(KEEP_FINISHED_DAYS);
