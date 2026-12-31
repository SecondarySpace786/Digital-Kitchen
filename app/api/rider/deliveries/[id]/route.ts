import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { riderAction, riderActionInput } from "@/services/delivery/lifecycle.service";
import { requireDelivery } from "@/services/delivery/ready";
import { requireRider } from "@/services/delivery/rider-identity.service";

export const POST = route<{ id: string }>(async (request, { id }) => {
  const viewer = await requireApiPermission("delivery.rider_only");
  await requireDelivery();
  const rider = await requireRider(viewer);
  await riderAction(rider.actor, rider.restaurantId, id, riderActionInput.parse(await request.json()));
});
