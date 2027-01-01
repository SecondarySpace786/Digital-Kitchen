import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import {
  buildCanonicalUrl,
  parseRestaurantSeoSettings,
  PLATFORM_FEATURES,
} from "@/lib/seo/engine";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    {
      url: buildCanonicalUrl("/"),
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: buildCanonicalUrl("/features"),
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    ...PLATFORM_FEATURES.map((f) => ({
      url: buildCanonicalUrl(`/features/${f.slug}`),
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];

  try {
    const restaurants = await prisma.restaurant.findMany({
      where: {
        isActive: true,
        demoWorkspace: { is: null },
      },
      select: {
        slug: true,
        updatedAt: true,
        alertThresholds: true,
        onlineBookingEnabled: true,
        publicReviewsEnabled: true,
      },
      take: 1000,
    });

    for (const r of restaurants) {
      const seo = parseRestaurantSeoSettings(r.alertThresholds);
      if (!seo.publicProfileEnabled || !seo.allowIndexing) continue;

      entries.push({
        url: buildCanonicalUrl(`/delivery/${r.slug}`),
        lastModified: r.updatedAt,
        changeFrequency: "daily",
        priority: 0.85,
      });

      if (r.onlineBookingEnabled) {
        entries.push({
          url: buildCanonicalUrl(`/book/${r.slug}`),
          lastModified: r.updatedAt,
          changeFrequency: "weekly",
          priority: 0.7,
        });
      }

      if (r.publicReviewsEnabled) {
        entries.push({
          url: buildCanonicalUrl(`/reviews/${r.slug}`),
          lastModified: r.updatedAt,
          changeFrequency: "weekly",
          priority: 0.65,
        });
      }
    }
  } catch (error) {
    console.warn("[SITEMAP_DB_FALLBACK]", error);
  }

  return entries;
}
