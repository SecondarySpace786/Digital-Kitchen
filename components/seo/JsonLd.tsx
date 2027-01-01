import { serializeJsonLd } from "@/lib/seo/json-ld";

/** Facts about the page for search engines. They must match what the page shows. */
export const JsonLd = ({ data }: { data: object }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />
);
