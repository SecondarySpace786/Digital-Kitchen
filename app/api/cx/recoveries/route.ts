import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { listRecoveries } from "@/services/cx/recovery.service";

export const GET = route(async () => {
  const viewer = await requireApiPermission("complaints.view", "finance.reports", "finance.approve");
  await requireCx();
  return listRecoveries(viewer);
});
