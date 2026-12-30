import { z } from "zod";
import { ForbiddenError } from "@/lib/errors";
import { can } from "@/lib/access";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { acknowledgeRecognition, activeAttention, confirmRecognition } from "@/services/cx/recognition.service";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("acknowledge") }),
  z.object({ action: z.literal("confirm"), customerId: z.string().min(1).max(60).nullable() }),
]);

export const PATCH = route<{ id: string }>(async (request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  const input = schema.parse(await request.json());
  if (input.action === "confirm") {
    if (!can(viewer, "complaints.manage", "customers.manage")) throw new ForbiddenError();
    return void (await confirmRecognition(viewer, id, input.customerId));
  }
  // Only someone who was shown this guest can say they have seen it.
  if (!(await activeAttention(viewer)).some((row) => row.id === id) && !can(viewer, "complaints.view")) throw new ForbiddenError();
  await acknowledgeRecognition(viewer, id);
});
