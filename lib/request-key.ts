import { tabBranch } from "@/lib/organization/tab-branch";

export const REQUEST_KEY_HEADER = "Idempotency-Key";
const KEEP_MS = 10 * 60_000;
const PREFIX = "request:";

function fingerprint(text: string) {
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a, 33) ^ text.charCodeAt(i);
    b = Math.imul(b, 31) ^ text.charCodeAt(i);
  }
  return `${PREFIX}${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}-${text.length}`;
}

function read(name: string) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(name) ?? "null") as { key: string; at: number } | null;
    return saved && Date.now() - saved.at < KEEP_MS ? saved.key : null;
  } catch {
    return null;
  }
}

function write(name: string, key: string | null) {
  try {
    if (key) sessionStorage.setItem(name, JSON.stringify({ key, at: Date.now() }));
    else sessionStorage.removeItem(name);
  } catch {
    // Private mode: retries after a refresh are then not recognised.
  }
}

/**
 * A fetch for writes that must not happen twice. The same request keeps its key until the server gives
 * a clear answer, so a second click, a retry or a refresh after a lost reply repeats the key.
 */
export async function fetchOnce(url: string, init: RequestInit & { body: string }) {
  const name = fingerprint(`${init.method ?? "POST"} ${url} ${tabBranch() ?? ""} ${init.body}`);
  const key = read(name) ?? crypto.randomUUID();
  write(name, key);
  const response = await fetch(url, { ...init, headers: { ...init.headers, [REQUEST_KEY_HEADER]: key } });
  if (response.status < 500 && !(await isPending(response))) write(name, null);
  return response;
}

async function isPending(response: Response) {
  if (response.status !== 409) return false;
  const body = await response.clone().json().catch(() => null);
  return body?.error?.code === "STILL_SAVING";
}
