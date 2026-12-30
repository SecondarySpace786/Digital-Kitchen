import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { markAlertRead } from "@/services/cx/alert.service";
import { requireCx } from "@/services/cx/ready";

export const POST = route<{ id: string }>(async (_request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  await markAlertRead(viewer, id);
});
