import { z } from "zod";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { listZones, removeZone, saveZone, zoneInput } from "@/services/delivery/config.service";
import { mapConfig } from "@/services/delivery/maps.service";
import { feeChangeInput, placeInput, planDelivery } from "@/services/delivery/order.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("delivery.manage");
  await requireDelivery();
  return { ...(await listZones(restaurantId)), map: mapConfig() };
});

const testInput = placeInput.extend({ test: z.literal(true), subtotal: z.coerce.number().min(0).max(1_000_000), payment: z.string().max(20).default("CASH"), feeChange: feeChangeInput.nullish() });

/** Saves a zone, or with `test` answers what an order to a place would cost. */
export const POST = route(async (request) => {
  const body = await request.json();
  if (body?.test) {
    const viewer = await requireApiPermission("delivery.manage", "orders.create");
    await requireDelivery();
    const input = testInput.parse(body);
    const plan = await planDelivery(viewer.restaurantId, { place: input, subtotal: input.subtotal, payment: input.payment, staff: { name: viewer.name, change: input.feeChange } }, { check: false });
    return { ...plan!.quote, charged: plan!.fee };
  }
  const viewer = await requireApiPermission("delivery.approve");
  await requireDelivery();
  return saveZone(viewer, zoneInput.parse(body));
});

export const DELETE = route(async (request) => {
  const viewer = await requireApiPermission("delivery.approve");
  await requireDelivery();
  await removeZone(viewer, z.string().min(1).parse(request.nextUrl.searchParams.get("id")));
});
