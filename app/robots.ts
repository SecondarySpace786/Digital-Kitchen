import type { MetadataRoute } from "next";
import { getSiteUrl, PRIVATE_DISALLOW_PATHS } from "@/lib/seo/engine";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/features", "/features/", "/delivery/", "/book/", "/reviews/"],
        disallow: [...PRIVATE_DISALLOW_PATHS],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
