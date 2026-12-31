import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { getOverview, openBoard, periodQuery } from "@/services/delivery/board.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route(async (request) => {
  const { restaurantId } = await requireApiPermission("delivery.manage");
  await requireDelivery();
  await openBoard(restaurantId);
  return getOverview(restaurantId, periodQuery.parse(query(request)));
});
