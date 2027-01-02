import { NotFoundError } from "@/lib/errors";
import { route } from "@/lib/route";
import { sitemapXml, xmlResponse } from "@/lib/seo/sitemap-xml";
import { branchPages, restaurantPages, sitePages } from "@/services/seo/sitemap.service";

export const GET = route<{ file: string }>(async (_request, { file }) => {
  if (file === "site") return xmlResponse(sitemapXml([...sitePages(), ...(await branchPages())]));
  const number = /^restaurants-([1-9]\d{0,5})$/.exec(file)?.[1];
  const pages = number ? await restaurantPages(Number(number)) : null;
  if (!pages) throw new NotFoundError("There is no such sitemap.");
  return xmlResponse(sitemapXml(pages));
});
