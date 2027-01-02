import { checkConnection, connectionNow, isReachable, watchConnection, type Reach } from "@/lib/offline/connection";
import type { HubConnection } from "@/services/local-hub/overview.service";
import { HubError, HubLink, isLost, type LinkState, type Phase } from "./client";
import { deviceKey, readHub, readSteps, removeSteps, saveStep, writeHub, type KnownHub } from "./device";
import type { DeviceType, HubEvent } from "./model";
import type { PrintJob, Replies, RequestData } from "./protocol";
import { settleSteps } from "./steps";

/** The one connection of this tab to the restaurant's Local Hub. */

export type Mode = "CLOUD" | "LOCAL" | "DEVICE";
/** The cloud first, then the Hub, then this device alone. */
export const modeOf = (reach: Reach, phase: Phase): Mode => (isReachable(reach) ? "CLOUD" : phase === "READY" ? "LOCAL" : "DEVICE");

export interface HubView { loaded: boolean; known: KnownHub | null; link: LinkState; deviceId: string | null; /** When the connection was last up. */ readyAt: number | null }
const NOTHING: LinkState = { phase: "OFF", address: null, hubName: null, hubVersion: null, self: null, cloud: null, board: null, responseMs: null, message: null, since: 0 };
export const HUB_AT_START: HubView = { loaded: false, known: null, link: NOTHING, deviceId: null, readyAt: null };

let view = HUB_AT_START;
const watchers = new Set<() => void>();
const set = (change: Partial<HubView>) => { view = { ...view, ...change }; watchers.forEach((watch) => watch()); };
export const hubNow = () => view;
export const watchHub = (watch: () => void) => { watchers.add(watch); return () => void watchers.delete(watch); };

const eventListeners = new Set<(event: HubEvent) => void>();
const jobListeners = new Set<(jobs: PrintJob[]) => void>();
export const onHubEvent = (listen: (event: HubEvent) => void) => { eventListeners.add(listen); return () => void eventListeners.delete(listen); };
export const onPrintJobs = (listen: (jobs: PrintJob[]) => void) => { jobListeners.add(listen); return () => void jobListeners.delete(listen); };

let link: HubLink | null = null;
const remember = async (known: KnownHub | null) => { set({ known }); await writeHub(known).catch(() => {}); };

let loading: Promise<HubLink> | null = null;
const ready = () => (loading ??= (async () => {
  const [key, known] = await Promise.all([deviceKey(), readHub()]);
  link = new HubLink({
    key, appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev", open: (url) => new WebSocket(url) as unknown as ReturnType<ConstructorParameters<typeof HubLink>[0]["open"]>,
    pass: () => (view.known?.pass && view.known.passUntil > Date.now() ? view.known.pass : null),
    changed: (state) => {
      // A kitchen screen has no live updates of its own, so the Hub's news about the cloud is its reason to look.
      const news = state.cloud?.state !== view.link.cloud?.state && view.link.cloud !== null;
      set({ link: state, ...(state.phase === "READY" ? { readyAt: Date.now() } : {}) });
      if (news) void checkConnection();
    },
    event: (event) => eventListeners.forEach((l) => l(event)), jobs: (jobs) => jobListeners.forEach((l) => l(jobs)),
    moved: (addresses) => { if (view.known && view.known.addresses.join() !== addresses.join()) void remember({ ...view.known, addresses }); },
  });
  set({ loaded: true, known, deviceId: key.deviceId });
  return link;
})().catch((error) => { loading = null; set({ loaded: true }); throw error; }));

const connect = () => { if (view.known && link) link.start(view.known); };

/** Asks the cloud which Hub belongs to this restaurant, where it is, and for a fresh proof of who is signed in. */
export async function refreshHub(): Promise<KnownHub | null> {
  await ready();
  const response = await fetch("/api/local-network?view=connect", { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("The connection details could not be loaded.");
  const { hub } = (await response.json()) as { hub: HubConnection | null };
  const before = view.known;
  if (!hub) {
    if (before) { link?.stop(); await remember(null); }
    return null;
  }
  const same = before?.hubId === hub.id;
  if (!same) link?.stop();
  await remember({ hubId: hub.id, restaurantId: hub.restaurantId, name: hub.name, addresses: hub.addresses, port: hub.port, paired: same && before.paired, pass: hub.pass, passUntil: hub.until, userId: null });
  if (view.known!.paired) { connect(); if (before?.pass !== hub.pass) void link?.refreshPass(); }
  return view.known;
}

/** Connects only devices that were paired, because others would be asked for a permission they have no use for. */
export async function startHub(signedIn: boolean) {
  await ready();
  if (view.known?.paired) connect();
  if (signedIn && isReachable(connectionNow().reach)) await refreshHub().catch(() => {});
}

export interface HubInvitation { hubId: string; restaurantId: string; name: string; addresses: string[]; port: number }
/** Opens the connection on a device that is not paired yet. */
export async function approachHub(invitation?: HubInvitation) {
  await ready();
  if (invitation && view.known?.hubId !== invitation.hubId) await remember({ ...invitation, paired: false, pass: null, passUntil: 0, userId: null });
  connect();
  link?.retry();
}
export async function pairDevice(input: { name: string; type: DeviceType; code?: string }) {
  const device = await (await ready()).pair(input);
  if (view.known) await remember({ ...view.known, paired: true });
  return device;
}
/** This device leaves. Its key stays, so a manager still recognises it. */
export async function leaveHub() { link?.stop(); if (view.known) await remember({ ...view.known, paired: false }); }
/** After signing out, nobody can act in that person's name here. A shared kitchen screen keeps working. */
export async function forgetPerson() {
  const known = await readHub().catch(() => null);
  if (known) await writeHub({ ...known, pass: null, passUntil: 0 }).catch(() => {});
}

export const askHub: HubLink["request"] = (type, data) => link?.request(type, data) ?? Promise.reject(new HubError("UNREACHABLE", "The Local Hub cannot be reached."));
export const retryHub = () => link?.retry();

const personNow = () => view.link.self?.person?.id ?? null;
/** Moves an order. The step is on this device first and stays until the cloud has it. */
export async function moveOrderOnHub(data: RequestData<"order.move">): Promise<Replies["order.move"]> {
  const { known } = view;
  if (known) await saveStep({ id: data.op, restaurantId: known.restaurantId, personId: personNow(), at: new Date().toISOString(), data }).catch(() => {});
  try {
    return await askHub("order.move", data);
  } catch (error) {
    // A lost answer leaves it open whether the Hub has the step, so it is asked again after the next connection.
    if (!isLost(error)) await removeSteps([data.op]).catch(() => {});
    throw error;
  }
}

let settling = false;
/** Lets go of steps that are online, and hands missing ones to a Hub that was replaced or restored. */
export async function catchUpSteps() {
  const { known, link: { phase } } = view;
  if (settling || phase !== "READY" || !known) return;
  settling = true;
  try {
    await settleSteps({ read: readSteps, remove: removeSteps }, { states: (ids) => askHub("step.status", { ids }), repeat: (data) => askHub("order.move", data) }, { restaurantId: known.restaurantId, personId: personNow() }, (error) => (error instanceof HubError && !isLost(error) ? error.code : null));
  } catch { /* An older Hub does not know the question, or the connection broke. The steps stay here. */ } finally {
    settling = false;
  }
}

/** Something changed online, so the Hub looks now instead of in a while. */
let nudged = 0;
export function nudgeHub() {
  if (view.link.phase !== "READY" || Date.now() - nudged < 1500) return;
  nudged = Date.now();
  void askHub("nudge", {}).catch(() => {});
}

const PASS_EVERY_MS = 30 * 60_000;
/** Keeps the connection fresh while a page is open. Returns what stops it. */
export function keepHub(signedIn: boolean) {
  void startHub(signedIn).catch(() => {});
  let reachable = isReachable(connectionNow().reach);
  const stop = watchConnection(() => {
    const now = isReachable(connectionNow().reach);
    if (now && !reachable && signedIn) void refreshHub().catch(() => {});
    if (!now && reachable) link?.retry();
    reachable = now;
  });
  const timer = setInterval(() => { if (signedIn && reachable) void refreshHub().catch(() => {}); }, PASS_EVERY_MS);
  const onFront = () => { if (document.visibilityState === "visible") link?.retry(); };
  document.addEventListener("visibilitychange", onFront);
  window.addEventListener("online", onFront);
  return () => { stop(); clearInterval(timer); document.removeEventListener("visibilitychange", onFront); window.removeEventListener("online", onFront); };
}
