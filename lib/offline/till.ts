import type { PosDraft } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";
import { putAll, readAll, readOne, removeAll } from "./db";
import { queueChanged } from "./queue";
import { EXPIRED_MENU_HOURS, OLD_MENU_HOURS, type Scope } from "./records";

/** What the till needs to open without a connection: the menu, the tables and who was signed in. Never held orders, map keys or customers. */
export interface TillCopy { key: string; version: 1; savedAt: number; scope: Scope; restaurantName: string; data: PosData }

/** The copy that was saved last, whatever the branch. */
const LAST = "till";
const keyOf = (restaurantId: string) => `${LAST}:${restaurantId}`;

export const saveTill = (data: PosData, savedAt = Date.now()) =>
  putAll("till", [LAST, keyOf(data.restaurant.id)].map((key) => ({
    key, version: 1, savedAt, scope: { restaurantId: data.restaurant.id, userId: data.viewerId, supervisor: data.supervisor }, restaurantName: data.restaurant.name,
    data: { ...data, holds: [], delivery: data.delivery && { ...data.delivery, map: null } },
  })));

/** The till of one branch. Without a branch, the one that was used last on this device. */
export async function readTill(restaurantId: string | null = null): Promise<TillCopy | null> {
  const last = (await readOne("till", LAST)) as TillCopy | undefined;
  const row = (!restaurantId || last?.scope?.restaurantId === restaurantId ? last : await readOne("till", keyOf(restaurantId))) as TillCopy | undefined;
  return row?.version === 1 && row.data?.restaurant && Array.isArray(row.data.dishes) ? row : null;
}

/** After this, the till on this device opens only for someone who signs in. Waiting sales stay. */
export const forgetTill = async () => removeAll("till", ((await readAll("till")) as TillCopy[]).map((row) => row.key));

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
