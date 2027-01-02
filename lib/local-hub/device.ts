import type { DeviceKey } from "./client";
import type { Step } from "./steps";

/** What this browser remembers about its Local Hub. Kept apart from the sales, so that neither can harm the other. */
const NAME = "tableos-hub";
const STORE = "items";

export interface KnownHub { hubId: string; restaurantId: string; name: string; addresses: string[]; port: number; paired: boolean; pass: string | null; passUntil: number; userId: string | null }

let opening: Promise<IDBDatabase> | null = null;
const open = () => (opening ??= new Promise<IDBDatabase>((done, fail) => {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onerror = () => fail(request.error);
  request.onsuccess = () => { request.result.onclose = () => { opening = null; }; done(request.result); };
}).catch((error) => { opening = null; throw error; }));

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(STORE, mode);
  const request = work(tx.objectStore(STORE));
  return new Promise((done, fail) => { tx.oncomplete = () => done(request.result); tx.onabort = tx.onerror = () => fail(tx.error); });
}

export const readHub = async () => ((await run("readonly", (s) => s.get("hub"))) as KnownHub | undefined) ?? null;
export const writeHub = (hub: KnownHub | null) => run<unknown>("readwrite", (s) => (hub ? s.put(hub, "hub") : s.delete("hub")) as IDBRequest<unknown>);

const STEP = "step:";
const allSteps = () => IDBKeyRange.bound(STEP, `${STEP}\uffff`);
export const saveStep = (step: Step) => run<IDBValidKey>("readwrite", (s) => s.put(step, STEP + step.id));
export const readSteps = async () => (await run("readonly", (s) => s.getAll(allSteps()))) as Step[];
export const removeSteps = async (ids: string[]) => { for (const id of ids) await run<unknown>("readwrite", (s) => s.delete(STEP + id) as IDBRequest<unknown>); };

const text = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** The key that says "I am this device". The browser never lets its private half out, not even to this page. */
export async function deviceKey(): Promise<DeviceKey> {
  const saved = (await run("readonly", (s) => s.get("key"))) as CryptoKeyPair | undefined;
  const made = saved ?? (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]));
  // Two tabs may get here at once. The one that saves first decides, and the other uses its key.
  if (!saved) await run("readwrite", (s) => s.add(made, "key")).catch(() => {});
  const pair = saved ?? ((await run("readonly", (s) => s.get("key"))) as CryptoKeyPair);
  const { x, y } = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as { x: string; y: string };
  const id = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${x}.${y}`));
  return {
    deviceId: [...new Uint8Array(id)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32), publicKey: { kty: "EC", crv: "P-256", x, y },
    sign: async (data) => text(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, data as BufferSource)),
  };
}
