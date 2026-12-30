import { z } from "zod";
import { can } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { automationSchema } from "@/lib/loyalty/campaigns";
import { requireApiPermission } from "@/lib/tenant";
import { route } from "@/lib/route";
import { deleteAutomation, listAutomations, saveAutomation, switchAutomation } from "@/services/campaigns/automation.service";
import { requireLoyalty } from "@/services/loyalty/ready";

const id = z.string().min(1).max(64);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: id.nullish(), data: automationSchema }),
  z.object({ action: z.literal("switch"), id, isActive: z.boolean() }),
  z.object({ action: z.literal("delete"), id }),
]);

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  return listAutomations(restaurantId);
});

export const POST = route(async (request) => {
  const staff = await requireApiPermission("campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  const body = input.parse(await request.json());
  const goesLive = (body.action === "save" && body.data.isActive) || (body.action === "switch" && body.isActive);
  if (goesLive && !can(staff, "campaigns.approve")) throw new ForbiddenError("Someone who may approve campaigns has to switch this on.");
  if (body.action !== "switch" && !can(staff, "campaigns.manage")) throw new ForbiddenError();
  switch (body.action) {
    case "save": return saveAutomation(staff, body.id ?? null, body.data);
    case "switch": return switchAutomation(staff, body.id, body.isActive);
    case "delete": return deleteAutomation(staff, body.id);
  }
});
