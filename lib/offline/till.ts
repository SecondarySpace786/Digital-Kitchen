import type { PosDraft } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";
import { putAll, readAll, readOne, removeAll } from "./db";
import { queueChanged } from "./queue";
import { EXPIRED_MENU_HOURS, OLD_MENU_HOURS, type Scope } from "./records";

/** What the till needs to open without a connection: the menu, the tables and who was signed in. Never held orders, map keys or customers. */
export interface TillCopy { key: "till"; version: 1; savedAt: number; scope: Scope; restaurantName: string; data: PosData }

const KEY = "till";

export const saveTill = (data: PosData, savedAt = Date.now()) =>
  putAll("till", [{
    key: KEY, version: 1, savedAt, scope: { restaurantId: data.restaurant.id, userId: data.viewerId, supervisor: data.supervisor }, restaurantName: data.restaurant.name,
    data: { ...data, holds: [], delivery: data.delivery && { ...data.delivery, map: null } },
  }]);

export async function readTill(): Promise<TillCopy | null> {
  const row = (await readOne("till", KEY)) as TillCopy | undefined;
  return row?.version === 1 && row.data?.restaurant && Array.isArray(row.data.dishes) ? row : null;
}

/** After this, the till on this device opens only for someone who signs in. Waiting sales stay. */
export const forgetTill = () => removeAll("till", [KEY]);

export function menuAge(savedAt: number, now = Date.now()) {
  const hours = (now - savedAt) / 3_600_000;
  return { hours, old: hours > OLD_MENU_HOURS, expired: hours > EXPIRED_MENU_HOURS || hours < -1 };
}

/** An order put aside on this device. */
export interface LocalDraft { id: string; restaurantId: string; userId: string; reference: string; total: number; createdAt: string; by: string; draft: PosDraft }

export const saveDraft = async (draft: LocalDraft) => { await putAll("drafts", [draft]); queueChanged(); };
export const removeDraft = async (id: string) => { await removeAll("drafts", [id]); queueChanged(); };
export const readDrafts = async (scope: Pick<Scope, "restaurantId" | "userId">) =>
  ((await readAll("drafts")) as LocalDraft[]).filter((d) => d?.restaurantId === scope.restaurantId && d.userId === scope.userId && d.draft).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** Names this browser, not a person, so staff can tell two tills apart. */
export function deviceId() {
  try {
    const known = localStorage.getItem("tableos-device");
    if (known) return known;
    const id = `${crypto.randomUUID().slice(0, 8)}`;
    localStorage.setItem("tableos-device", id);
    return id;
  } catch {
    return "unknown";
  }
}
