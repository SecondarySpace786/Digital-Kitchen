import "server-only";
import { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { PosSettingsInput } from "@/lib/validations/pos";
import type { PosActor } from "./context";

export const DEFAULT_SETTINGS: PosSettingsInput = {
  maxDiscountPercent: 100,
  requireDrawer: false,
  receiptWidth: 80,
  defaultOrderType: "DINE_IN",
  showImages: true,
  barcodes: {},
};

/** True when prisma/phase04.sql has not been applied to this database yet. */
export const isMissingTable = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021";

export const setupNeeded = () =>
  new AppError("Held orders and POS settings need the Phase 04 database update (prisma/phase04.sql).", 503, "SETUP_REQUIRED");

export async function getPosSettings(restaurantId: string): Promise<{ settings: PosSettingsInput; ready: boolean }> {
  try {
    const row = await prisma.posSettings.findUnique({ where: { restaurantId } });
    if (!row) return { settings: DEFAULT_SETTINGS, ready: true };
    return {
      ready: true,
      settings: {
        maxDiscountPercent: Number(row.maxDiscountPercent),
        requireDrawer: row.requireDrawer,
        receiptWidth: row.receiptWidth === 58 ? 58 : 80,
        defaultOrderType: row.defaultOrderType,
        showImages: row.showImages,
        barcodes: (row.barcodes ?? {}) as Record<string, string>,
      },
    };
  } catch (error) {
    if (isMissingTable(error)) return { settings: DEFAULT_SETTINGS, ready: false };
    throw error;
  }
}

export async function savePosSettings(actor: PosActor, settings: PosSettingsInput) {
  try {
    await prisma.posSettings.upsert({
      where: { restaurantId: actor.restaurantId },
      create: { ...settings, restaurantId: actor.restaurantId },
      update: settings,
    });
  } catch (error) {
    throw isMissingTable(error) ? setupNeeded() : error;
  }
}
