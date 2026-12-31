import { route } from "@/lib/route";
import { assertRateLimit } from "@/lib/rate-limit";
import { requireApiPermission } from "@/lib/tenant";
import { positionInput, recordPosition } from "@/services/delivery/location.service";
import { requireDelivery } from "@/services/delivery/ready";
import { requireRider } from "@/services/delivery/rider-identity.service";

export const POST = route(async (request) => {
  const viewer = await requireApiPermission("delivery.rider_only");
  await requireDelivery();
  const rider = await requireRider(viewer);
  assertRateLimit(`gps:${rider.id}`, 60, 60_000);
  return recordPosition(rider, positionInput.parse(await request.json()));
});
