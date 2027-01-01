import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo/site";

/**
 * Only the data interface is closed to crawlers. Private pages stay open on purpose: they answer
 * "noindex", and a crawler that is not allowed to open a page never sees that answer.
 * The two open parts hold receipts and bills, for the same reason.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/api/public/r/", "/api/payments/"], disallow: ["/api/"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
