import "server-only";
import { DEFAULT_SETTINGS, settingsInput, settingsSchema, type AnalyticsSettings } from "@/lib/analytics/settings";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { act, READERS, type Resource } from "./context";
import { analyticsReady, requireAnalytics } from "./ready";

export async function readSettings(restaurantId: string): Promise<AnalyticsSettings> {
  if (!(await analyticsReady())) return DEFAULT_SETTINGS;
  const row = await prisma.analyticsSettings.findUnique({ where: { restaurantId } });
  return settingsSchema.parse(row?.settings ?? {});
}

export const settingsResource: Resource = {
  any: READERS,
  read: async (actor) => ({ ready: await analyticsReady(), settings: await readSettings(actor.restaurantId) }),
  actions: {
    save: act("settings.manage", settingsInput, async (actor, input) => {
      await requireAnalytics();
      const settings = { ...(await readSettings(actor.restaurantId)), ...input };
      const where = { restaurantId: actor.restaurantId };
      await prisma.analyticsSettings.upsert({ where, create: { ...where, settings }, update: { settings } });
      await recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: `Changed analytics settings: ${Object.keys(input).join(", ")}`, entityType: "AnalyticsSettings", entityId: actor.restaurantId });
      return { settings };
    }),
  },
};
