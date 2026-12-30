import { cxSettingsSchema } from "@/lib/cx/settings";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { mergeThresholds, readExperience } from "@/services/cx/settings.service";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("settings.manage");
  return { settings: (await readExperience(restaurantId)).cx };
});

export const PATCH = route(async (request) => {
  const { restaurantId, userId } = await requireApiPermission("settings.manage");
  const change = cxSettingsSchema.partial().parse(await request.json());
  await prisma.$transaction(async (tx) => {
    const current = (await readExperience(restaurantId, tx)).cx;
    await mergeThresholds(tx, restaurantId, () => ({ customerExperience: { ...current, ...change } }));
    await recordStaffActivitySafe(tx, { restaurantId, userId, action: "Changed customer experience settings", entityType: "Restaurant", entityId: restaurantId });
  });
  return { settings: (await readExperience(restaurantId)).cx };
});
