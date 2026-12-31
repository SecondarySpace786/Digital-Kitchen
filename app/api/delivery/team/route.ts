import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireDelivery } from "@/services/delivery/ready";
import { addRider, listRiders, newRiderInput } from "@/services/delivery/riders.service";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("delivery.manage", "delivery.settle");
  await requireDelivery();
  return listRiders(restaurantId);
});

export const POST = route(async (request) => {
  const viewer = await requireApiPermission("delivery.approve");
  await requireDelivery();
  return addRider(viewer, newRiderInput.parse(await request.json()));
});
