import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { getAnalytics } from "@/services/delivery/analytics.service";
import { openBoard, periodQuery } from "@/services/delivery/board.service";
import { analyticsFile } from "@/services/delivery/documents.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route(async (request) => {
  const { restaurantId } = await requireApiPermission("delivery.approve");
  await requireDelivery();
  const { format, ...params } = query(request);
  const input = periodQuery.parse(params);
  if (format === "csv" || format === "pdf") return analyticsFile(restaurantId, input, format);
  await openBoard(restaurantId);
  return getAnalytics(restaurantId, input);
});
