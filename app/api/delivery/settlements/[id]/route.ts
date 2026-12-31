import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { settlementPdf } from "@/services/delivery/documents.service";
import { requireDelivery } from "@/services/delivery/ready";
import { getSettlement } from "@/services/delivery/settlement.service";

export const GET = route<{ id: string }>(async (request, { id }) => {
  const { restaurantId } = await requireApiPermission("delivery.settle");
  await requireDelivery();
  return request.nextUrl.searchParams.get("format") === "pdf" ? settlementPdf(restaurantId, id) : getSettlement(restaurantId, id);
});
