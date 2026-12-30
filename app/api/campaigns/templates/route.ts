import { z } from "zod";
import { requireApiPermission } from "@/lib/tenant";
import { route } from "@/lib/route";
import { deleteTemplate, listTemplates, previewInput, previewMessage, saveTemplate, templateInput } from "@/services/campaigns/library.service";
import { requireLoyalty } from "@/services/loyalty/ready";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), data: templateInput }),
  z.object({ action: z.literal("delete"), id: z.string().min(1).max(64) }),
  z.object({ action: z.literal("preview"), data: previewInput }),
]);

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  return listTemplates(restaurantId);
});

export const POST = route(async (request) => {
  const staff = await requireApiPermission("campaigns.manage");
  await requireLoyalty();
  const body = input.parse(await request.json());
  switch (body.action) {
    case "save": return saveTemplate(staff, body.data);
    case "delete": return deleteTemplate(staff, body.id);
    case "preview": return previewMessage(staff.restaurantId, body.data);
  }
});
