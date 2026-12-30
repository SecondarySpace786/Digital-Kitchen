import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { complaintAnalytics } from "@/services/cx/analytics.service";
import { rangeOf } from "@/services/cx/export.service";
import { requireCx } from "@/services/cx/ready";

export const GET = route(async (request) => {
  const { restaurantId } = await requireApiPermission("complaints.view");
  await requireCx();
  return complaintAnalytics(restaurantId, await rangeOf(restaurantId, query(request)));
});
