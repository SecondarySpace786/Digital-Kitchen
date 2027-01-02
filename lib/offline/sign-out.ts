import { forgetPerson } from "@/lib/local-hub/browser";
import { readSales } from "./queue";
import { isWaiting } from "./records";
import { forgetTill } from "./till";

const PENDING = "tableos-sign-out";
const END = "/api/session/end";

/** Closes the till on this device at once. Without a connection the server ends the session as soon as it can be reached. */
export async function signOutHere() {
  await Promise.all([forgetTill().catch(() => {}), forgetPerson()]);
  try { localStorage.setItem(PENDING, "1"); } catch { /* Only the delayed sign-out is lost. */ }
  window.location.replace(END);
}

/** Finishes a sign-out that happened without a connection. */
export function finishSignOut() {
  try {
    if (!localStorage.getItem(PENDING)) return false;
  } catch {
    return false;
  }
  window.location.replace(END);
  return true;
}

export const signedOut = async () => {
  try { localStorage.removeItem(PENDING); } catch { /* Nothing was stored. */ }
  await Promise.all([forgetTill().catch(() => {}), forgetPerson()]);
};

export const waitingHere = async () => (await readSales().catch(() => ({ sales: [] }))).sales.filter(isWaiting).length;
