import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { complaintStats } from "@/services/cx/analytics.service";
import { requireCx } from "@/services/cx/ready";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("complaints.view");
  await requireCx();
  return complaintStats(restaurantId);
});
