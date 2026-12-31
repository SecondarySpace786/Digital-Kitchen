import { z } from "zod";
import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireDelivery } from "@/services/delivery/ready";
import { listSettlements, previewSettlement, settlementAction, settlementInput } from "@/services/delivery/settlement.service";

const listInput = z.object({ status: z.string().max(20).optional(), riderId: z.string().max(64).optional(), page: z.coerce.number().int().min(1).default(1), preview: z.string().optional(), mode: z.enum(["GROSS", "NET"]).default("GROSS"), pay: z.enum(["0", "1"]).default("1") });

export const GET = route(async (request) => {
  const { restaurantId } = await requireApiPermission("delivery.settle");
  await requireDelivery();
  const input = listInput.parse(query(request));
  return input.preview ? previewSettlement(restaurantId, input.preview, input.mode, input.pay === "1") : listSettlements(restaurantId, input);
});

export const POST = route(async (request) => {
  const viewer = await requireApiPermission("delivery.settle");
  await requireDelivery();
  return (await settlementAction(viewer, settlementInput.parse(await request.json()))) ?? { ok: true };
});
