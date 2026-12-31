import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { suggestRiders } from "@/services/delivery/dispatch.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route<{ id: string }>(async (_request, { id }) => {
  const { restaurantId } = await requireApiPermission("delivery.manage");
  await requireDelivery();
  return suggestRiders(restaurantId, id);
});
