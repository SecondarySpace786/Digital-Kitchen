"use client";

import { readSales } from "@/lib/offline/queue";
import { isWaiting } from "@/lib/offline/records";
import { hasUnsaved } from "@/components/navigation/unsaved";
import { readStored } from "@/features/pos/storage";
import { requestJson } from "@/features/staff/request";

const SEEN_KEY = "tableos_tab_branch";
const recentKey = (userId: string) => `tableos_recent_branches:${userId}`;
const MAX_RECENT = 4;

/** What would be left behind in the branch somebody is leaving, in words. Nothing of it is ever deleted. */
export async function leftBehind(branchId: string, userId: string) {
  const left: string[] = [];
  if (hasUnsaved()) left.push("This page has changes that are not saved. They will be lost.");
  const cart = readStored<{ lines?: unknown[] }>(`pos-cart:${branchId}:${userId}`, {});
  if (cart.lines?.length) left.push(`The till has an open sale with ${cart.lines.length} ${cart.lines.length === 1 ? "item" : "items"}. It stays on this device until you come back to this branch.`);
  const waiting = (await readSales().catch(() => ({ sales: [] }))).sales.filter((sale) => sale.restaurantId === branchId && isWaiting(sale)).length;
  if (waiting) left.push(`${waiting} offline ${waiting === 1 ? "sale has" : "sales have"} not been sent yet. They are kept on this device and are sent when this branch is open again here.`);
  return left;
}

export const readRecent = (userId: string) => readStored<string[]>(recentKey(userId), []);

function remember(userId: string, branchId: string) {
  try {
    localStorage.setItem(recentKey(userId), JSON.stringify([branchId, ...readRecent(userId).filter((id) => id !== branchId)].slice(0, MAX_RECENT)));
    sessionStorage.setItem(SEEN_KEY, branchId);
  } catch {
    // Without storage the list of recent branches stays empty.
  }
}

/** Opens another branch with a full page load, so nothing of the old one stays on the screen or in memory. */
export async function openBranch(userId: string, branchId: string, href?: string) {
  const reply = await requestJson<{ href: string }>("/api/branches", "POST", { branchId });
  remember(userId, branchId);
  window.location.assign(href ?? reply.href);
}

/** True when this tab showed another branch before it was reloaded. */
export function tabMoved(branchId: string) {
  try {
    const before = sessionStorage.getItem(SEEN_KEY);
    sessionStorage.setItem(SEEN_KEY, branchId);
    return !!before && before !== branchId;
  } catch {
    return false;
  }
}
