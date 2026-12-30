import { requireApiPermission } from "@/lib/tenant";
import { query, route } from "@/lib/route";
import { getOverview, overviewQuery } from "@/services/loyalty/overview.service";
import { requireLoyalty } from "@/services/loyalty/ready";

export const GET = route(async (request) => {
  const staff = await requireApiPermission("customers.view");
  await requireLoyalty();
  return getOverview(staff.restaurantId, overviewQuery.parse(query(request)));
});
