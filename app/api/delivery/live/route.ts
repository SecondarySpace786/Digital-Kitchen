import { z } from "zod";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { getLiveMap, openBoard } from "@/services/delivery/board.service";
import { setStops } from "@/services/delivery/dispatch.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("delivery.manage");
  await requireDelivery();
  await openBoard(restaurantId);
  return getLiveMap(restaurantId);
});

const stopsInput = z.object({ riderId: z.string().min(1), stops: z.array(z.string().max(64)).min(1).max(50) });

/** Sets the order in which a rider visits their stops. */
export const PUT = route(async (request) => {
  const { restaurantId } = await requireApiPermission("delivery.manage");
  await requireDelivery();
  const { riderId, stops } = stopsInput.parse(await request.json());
  await setStops(restaurantId, riderId, stops);
  return getLiveMap(restaurantId);
});
