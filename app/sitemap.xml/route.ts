import { route } from "@/lib/route";
import { sitemapIndexXml, xmlResponse } from "@/lib/seo/sitemap-xml";
import { sitemapFiles } from "@/services/seo/sitemap.service";

// A failed read answers with an error, never with a shorter list: search engines would drop what is missing.
export const GET = route(async () => xmlResponse(sitemapIndexXml(await sitemapFiles())));
