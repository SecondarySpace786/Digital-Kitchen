import { readSales } from "./queue";
import { isWaiting } from "./records";
import { forgetTill } from "./till";

const PENDING = "tableos-sign-out";
const END = "/api/session/end";

/** Closes the till on this device at once. Without a connection the server ends the session as soon as it can be reached. */
export async function signOutHere() {
  await forgetTill().catch(() => {});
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
  await forgetTill().catch(() => {});
};

export const waitingHere = async () => (await readSales().catch(() => ({ sales: [] }))).sales.filter(isWaiting).length;
