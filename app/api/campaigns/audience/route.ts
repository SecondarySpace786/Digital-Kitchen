import { z } from "zod";
import { audienceSchema, MESSAGE_CHANNELS, type MessageChannel } from "@/lib/loyalty/campaigns";
import { segmentRulesSchema } from "@/lib/loyalty/segments";
import { requireApiPermission } from "@/lib/tenant";
import { query, route } from "@/lib/route";
import { previewAudience } from "@/services/campaigns/audience.service";
import { deleteSegment, findCustomers, listSegments, previewSegment, saveSegment, segmentInput } from "@/services/campaigns/library.service";
import { requireLoyalty } from "@/services/loyalty/ready";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), audience: audienceSchema, channels: z.array(z.enum(Object.keys(MESSAGE_CHANNELS) as [MessageChannel, ...MessageChannel[]])) }),
  z.object({ action: z.literal("preview-rules"), rules: segmentRulesSchema }),
  z.object({ action: z.literal("save"), data: segmentInput }),
  z.object({ action: z.literal("delete"), id: z.string().min(1).max(64) }),
]);

export const GET = route(async (request) => {
  const { restaurantId } = await requireApiPermission("campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  const { view, search = "" } = query(request);
  if (view === "customers") return findCustomers(restaurantId, search.trim().slice(0, 100));
  return listSegments(restaurantId);
});

export const POST = route(async (request) => {
  const staff = await requireApiPermission("campaigns.manage");
  await requireLoyalty();
  const body = input.parse(await request.json());
  switch (body.action) {
    case "preview": return previewAudience(staff.restaurantId, body.audience, body.channels);
    case "preview-rules": return previewSegment(staff.restaurantId, body.rules);
    case "save": return saveSegment(staff, body.data);
    case "delete": return deleteSegment(staff, body.id);
  }
});
