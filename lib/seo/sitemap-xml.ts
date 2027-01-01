export interface SitemapEntry {
  url: string;
  /** When the page itself last changed. Left out when that is not known: a guessed date makes all of them worthless. */
  changedAt?: Date | null;
}

const NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const escapeXml = (text: string) => text.replace(/[&<>"']/g, (letter) => ESCAPES[letter]);

const list = (root: string, item: string, entries: SitemapEntry[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="${NAMESPACE}">\n${entries
    .map(({ url, changedAt }) => `<${item}><loc>${escapeXml(url)}</loc>${changedAt ? `<lastmod>${changedAt.toISOString()}</lastmod>` : ""}</${item}>\n`)
    .join("")}</${root}>\n`;

export const sitemapXml = (entries: SitemapEntry[]) => list("urlset", "url", entries);
export const sitemapIndexXml = (entries: SitemapEntry[]) => list("sitemapindex", "sitemap", entries);

/** A few minutes at the edge: crawlers then cost one database read, and a hidden restaurant leaves the list soon. */
const FRESH_SECONDS = 300;
export const xmlResponse = (xml: string) =>
  new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": `public, max-age=0, s-maxage=${FRESH_SECONDS}` } });
