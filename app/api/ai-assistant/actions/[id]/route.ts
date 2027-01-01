import { z } from "zod";
import { ForbiddenError } from "@/lib/errors";
import { assertSharedLimit } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { cancel, confirm } from "@/services/ai/actions.service";
import { requireSwitchedOn, settingsOf } from "@/services/ai/settings.service";

const body = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("confirm"), values: z.record(z.string().max(40), z.union([z.string().max(500), z.number(), z.boolean()])) }),
  z.object({ decision: z.literal("cancel") }),
]);

/** The person's answer to something the assistant prepared. */
export const POST = route<{ id: string }>(async (request, { id }) => {
  const session = await requireApiPermission("ai.use");
  const input = body.parse(await request.json());
  if (input.decision === "cancel") return cancel(session, id);
  await Promise.all([requireSwitchedOn(session.restaurantId), assertSharedLimit(`assistant-action:${session.userId}`, 20, 60_000)]);
  if (!(await settingsOf(session.restaurantId)).actions) throw new ForbiddenError("Preparing changes is switched off in the assistant settings.");
  return confirm(session, id, input.values);
});
