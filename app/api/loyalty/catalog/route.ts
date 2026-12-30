import { z } from "zod";
import { can } from "@/lib/access";
import { requireApiPermission } from "@/lib/tenant";
import { route } from "@/lib/route";
import { addStandardLevels, cardInput, getCatalog, levelInput, offerInput, removeRecord, reviewAllLevels, rewardInput, saveCard, saveLevel, saveOffer, saveReward } from "@/services/loyalty/catalog.service";
import { requireLoyalty } from "@/services/loyalty/ready";

export const GET = route(async () => {
  const staff = await requireApiPermission("customers.view", "campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  return { ...(await getCatalog(staff.restaurantId)), can: { manage: can(staff, "loyalty.manage"), members: can(staff, "customers.loyalty") && can(staff, "customers.manage") } };
});

const change = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("level"), data: levelInput }),
  z.object({ kind: z.literal("reward"), data: rewardInput }),
  z.object({ kind: z.literal("offer"), data: offerInput }),
  z.object({ kind: z.literal("card"), data: cardInput }),
  z.object({ kind: z.literal("standard-levels") }),
  z.object({ kind: z.literal("review-levels") }),
]);

export const POST = route(async (request) => {
  const staff = await requireApiPermission("loyalty.manage");
  await requireLoyalty();
  const input = change.parse(await request.json());
  switch (input.kind) {
    case "level": return saveLevel(staff, input.data);
    case "reward": return saveReward(staff, input.data);
    case "offer": return saveOffer(staff, input.data);
    case "card": return saveCard(staff, input.data);
    case "standard-levels": return addStandardLevels(staff);
    case "review-levels": return reviewAllLevels(staff.restaurantId);
  }
});

const removal = z.object({ kind: z.enum(["level", "reward", "offer", "card"]), id: z.string().min(1).max(64) });
export const DELETE = route(async (request) => {
  const staff = await requireApiPermission("loyalty.manage");
  await requireLoyalty();
  const { kind, id } = removal.parse(await request.json());
  return removeRecord(staff, kind, id);
});
