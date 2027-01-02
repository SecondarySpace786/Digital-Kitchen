import type { RequestData } from "./protocol";

/** Kitchen and dining room steps stay on the device that took them until the cloud has them, so a broken Hub does not take them along. */
export interface Step { id: string; restaurantId: string; personId: string | null; at: string; data: RequestData<"order.move"> }

export const KEEP_STEPS_MS = 3 * 86_400_000;
const AT_ONCE = 200;

export interface StepStore { read(): Promise<Step[]>; remove(ids: string[]): Promise<unknown> }
export interface StepHub {
  states(ids: string[]): Promise<{ id: string; isOnline: boolean }[]>;
  /** Rejects with a code when the Hub says no, and with a lost connection otherwise. */
  repeat(data: RequestData<"order.move">): Promise<unknown>;
}

/** After this answer the step may still succeed later: its order has not reached this Hub yet. */
const MAY_COME = "ORDER_NOT_FOUND";

/**
 * Compares what this device did with what the Hub knows. A Hub that was replaced or restored gets the missing steps again,
 * in their order, with their own ids and times. So each has its effect once. Returns how many were repeated.
 */
export async function settleSteps(store: StepStore, hub: StepHub, who: { restaurantId: string; personId: string | null }, codeOf: (error: unknown) => string | null, now = Date.now()) {
  const all = await store.read();
  const old = all.filter((s) => now - Date.parse(s.at) > KEEP_STEPS_MS).map((s) => s.id);
  if (old.length) await store.remove(old);
  const steps = all.filter((s) => s.restaurantId === who.restaurantId && !old.includes(s.id)).sort((a, b) => a.at.localeCompare(b.at)).slice(0, AT_ONCE);
  if (!steps.length) return 0;
  const states = new Map((await hub.states(steps.map((s) => s.id))).map((s) => [s.id, s]));
  await store.remove(steps.filter((s) => states.get(s.id)?.isOnline).map((s) => s.id));
  let repeated = 0;
  // Only the same person repeats a step, so nobody's name ends up on somebody else's work.
  for (const step of steps.filter((s) => !states.has(s.id) && s.personId === who.personId)) {
    try {
      await hub.repeat({ ...step.data, op: step.id, at: step.at });
      repeated++;
    } catch (error) {
      const code = codeOf(error);
      if (!code) break;
      if (code !== MAY_COME) await store.remove([step.id]);
    }
  }
  return repeated;
}
