import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { recordStaffActivitySafe } from "@/lib/activity";
import { action, type Resource } from "./context";
import { getSettings } from "./stock.service";

const schema = z.object({
  enabled: z.boolean(),
  deductOnApproval: z.boolean(),
  allowNegative: z.boolean(),
  adjustmentApproval: z.boolean(),
  autoAvailability: z.boolean(),
  expiryWarningDays: z.coerce.number().int().min(1).max(365),
});

export const settingsResource: Resource = {
  permission: "inventory.view",
  read: async ({ restaurantId }) => ({ settings: await getSettings(prisma, restaurantId) }),
  actions: {
    save: action("settings.manage", schema, async ({ restaurantId, userId }, input) => {
      const current = await getSettings(prisma, restaurantId);
      // The activation time marks which orders are old and must be left alone.
      const enabledAt = input.enabled && !current.enabled ? new Date() : current.enabledAt;
      const data = { ...input, enabledAt };
      await prisma.inventorySettings.upsert({
        where: { restaurantId },
        create: { restaurantId, ...data },
        update: data,
      });
      await recordStaffActivitySafe(prisma, { restaurantId, userId, action: "Changed inventory settings", entityType: "Inventory" });
    }),
  },
};
