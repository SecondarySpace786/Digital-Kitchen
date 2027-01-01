import "server-only";
import type { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { NotFoundError } from "@/lib/errors";
import { seoHealth, type MenuCounts } from "@/lib/seo/health";
import { publicPagePath, restaurantPageWords } from "@/lib/seo/metadata";
import { formerSlugsOf, parseSeoSettings, type seoChangeSchema } from "@/lib/seo/settings";
import { absoluteUrl } from "@/lib/seo/site";
import type { PublicPage } from "@/lib/seo/visibility";
import { prisma } from "@/lib/prisma";
import { mergeThresholds } from "@/services/cx/settings.service";
import { getVenueById } from "@/services/seo/public-profile.service";

const PAGES: PublicPage[] = ["profile", "delivery", "book", "reviews"];

async function menuCounts(restaurantId: string): Promise<MenuCounts> {
  const shown = { restaurantId, isAvailable: true, category: { isActive: true } };
  const [dishes, withPicture, withDescription] = await Promise.all([
    prisma.menuItem.count({ where: shown }),
    prisma.menuItem.count({ where: { ...shown, imageUrl: { not: null }, NOT: { imageUrl: "" } } }),
    prisma.menuItem.count({ where: { ...shown, description: { not: null }, NOT: { description: "" } } }),
  ]);
  return { dishes, withPicture, withDescription };
}

export async function readSeoSettings(restaurantId: string) {
  const [venue, menu, row] = await Promise.all([
    getVenueById(restaurantId),
    menuCounts(restaurantId),
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { alertThresholds: true } }),
  ]);
  if (!venue) throw new NotFoundError("Restaurant not found.");
  const health = seoHealth(venue, venue.facts, menu);
  return {
    settings: { ...venue.seo, description: venue.description ?? "" },
    restaurant: { name: venue.name, slug: venue.slug, isDemo: venue.facts.isDemo, formerSlugs: formerSlugsOf(row?.alertThresholds), siteUrl: absoluteUrl("/") },
    auto: restaurantPageWords("profile", { ...venue, seo: { ...venue.seo, autoGenerate: true } }),
    branding: { logoUrl: venue.logoUrl, coverImageUrl: venue.coverImageUrl },
    pages: PAGES.map((page) => ({ page, path: publicPagePath(page, venue.slug), searchable: health.pages[page] })),
    health: { passed: health.passed, total: health.total, score: health.score, checks: health.checks },
  };
}
export type SeoSettingsView = Awaited<ReturnType<typeof readSeoSettings>>;

/** Changes only the fields that were sent, so two people can edit at the same time. */
export async function saveSeoSettings(actor: { restaurantId: string; userId: string }, { description, ...change }: z.infer<typeof seoChangeSchema>) {
  const { restaurantId, userId } = actor;
  await prisma.$transaction(async (tx) => {
    await mergeThresholds(tx, restaurantId, (saved) => ({ seo: { ...parseSeoSettings(saved), ...change } }));
    if (description !== undefined) await tx.restaurant.update({ where: { id: restaurantId }, data: { description: description || null } });
    await recordStaffActivitySafe(tx, {
      restaurantId, userId, action: "Changed search visibility settings", entityType: "Restaurant", entityId: restaurantId,
      metadata: { fields: [...Object.keys(change), ...(description === undefined ? [] : ["description"])] },
    });
  });
  return readSeoSettings(restaurantId);
}
