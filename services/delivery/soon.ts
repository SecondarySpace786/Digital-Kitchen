import "server-only";
import { after } from "next/server";

const GAP_MS = 5_000;
const last = new Map<string, number>();

async function run(restaurantId: string) {
  try {
    const { runDeliveryChores } = await import("./chores.service");
    await runDeliveryChores(restaurantId);
  } catch (error) {
    console.error("[DELIVERY_CHORES_ERROR]", error instanceof Error ? error.name : "unknown");
  }
}

/** Looks for riders and tidies up right after the response. A scheduled job catches anything missed here. */
export function deliverySoon(restaurantId: string, options: { gentle?: boolean } = {}) {
  if (options.gentle && Date.now() - (last.get(restaurantId) ?? 0) < GAP_MS) return;
  last.set(restaurantId, Date.now());
  try {
    after(() => run(restaurantId));
  } catch {
    // Outside a request there is no response to wait for, such as in a scheduled job.
  }
}
