import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { listDeliveries, listQuery, openBoard } from "@/services/delivery/board.service";
import { deliveriesCsv } from "@/services/delivery/documents.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route(async (request) => {
  const { restaurantId } = await requireApiPermission("delivery.manage");
  await requireDelivery();
  const params = query(request);
  const input = listQuery.parse(params);
  if (params.format === "csv") return deliveriesCsv(restaurantId, input);
  await openBoard(restaurantId);
  return listDeliveries(restaurantId, input);
});
