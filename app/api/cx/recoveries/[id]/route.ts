import { z } from "zod";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { completeRecovery, reviewRecovery } from "@/services/cx/recovery.service";

const schema = z.object({ action: z.enum(["approve", "reject", "complete"]), note: z.string().trim().max(500).default("") });

export const PATCH = route<{ id: string }>(async (request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  const { action, note } = schema.parse(await request.json());
  if (action === "complete") await completeRecovery(viewer, id);
  else await reviewRecovery(viewer, id, action === "approve", note);
});
