import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { deliverySlip } from "@/services/delivery/documents.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route<{ id: string }>(async (_request, { id }) => {
  const viewer = await requireApiPermission("delivery.manage");
  await requireDelivery();
  return deliverySlip(viewer, id);
});
