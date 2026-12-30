import "server-only";
import { after } from "next/server";

/** Answers an order or a new member right after the response. Anything missed here is picked up by the next scheduled run. */
export function answerEventsSoon(restaurantId: string) {
  try {
    after(async () => {
      try {
        const [{ processEvents }, { deliverMessages }] = await Promise.all([import("./automation.service"), import("./message.service")]);
        const { runs } = await processEvents(restaurantId);
        if (runs) await deliverMessages(restaurantId, { limit: 50 });
      } catch (error) {
        console.error("[LOYALTY_EVENTS_ERROR]", error instanceof Error ? error.name : "unknown");
      }
    });
  } catch {
    // Outside a request there is no response to wait for, such as in a scheduled job.
  }
}
