# SEO Architecture

How public pages are found, described and kept apart from private ones.

## 1. Request flow

```
visitor or crawler
      |
      v
  proxy.ts ---- name unknown ------> real 404
      |  \----- name was changed ---> 308 to the new name (API calls: answered in place)
      v
  public page ---> metadata + JSON-LD + HTML
      ^
      |
  services/seo/public-profile.service.ts  (one restaurant, by its name)
```

1. **Why the proxy checks names:** pages are streamed, so the status is sent before the page knows whether a restaurant exists. Without this check every wrong link would answer **200**, a "soft 404".
2. **Time limit:** the check waits at most **2 seconds**. If the database is slower, the page is served normally.

## 2. Where things are

| Part | File |
| --- | --- |
| **Site address** | `lib/seo/site.ts` |
| **Settings and their checks** | `lib/seo/settings.ts` |
| **Which pages may be listed** | `lib/seo/visibility.ts` |
| **Titles, descriptions, previews** | `lib/seo/metadata.ts`, `lib/seo/text.ts` |
| **Structured data** | `lib/seo/json-ld.ts`, `components/seo/JsonLd.tsx` |
| **Names in addresses** | `lib/seo/addresses.ts`, `services/seo/address.service.ts` |
| **Private pages** | `lib/seo/private-paths.ts`, used by `next.config.ts` |
| **Sitemap** | `services/seo/sitemap.service.ts`, `app/sitemap.xml`, `app/sitemaps/[file]` |
| **Health checks** | `lib/seo/health.ts` |
| **Feature page texts** | `lib/seo/features.ts` |
| **Backups** | `lib/seo/backup.ts` |

## 3. One rule for visibility

`searchablePages()` answers for the **robots tag**, the **sitemap** and the **settings screen**, so they cannot disagree. A page is listed only when all of these are true:

1. The restaurant is **active** and is **not a demo**.
2. **Public profile** and **Show in search engines** are on.
3. At least **one dish** is available.
4. The page itself is in use: **delivery** on, **bookings** on, or at least one **public review**.

## 4. Private pages

1. Private pages send **`X-Robots-Tag: noindex, nofollow`**.
2. They are **not** blocked in `robots.txt`. A crawler that may not open a page never sees its noindex, and could still list the address.
3. `robots.txt` closes only **`/api/`**.
4. Preview deployments (`VERCEL_ENV` other than `production`) are **noindex** as a whole.
5. `tests/seo.test.ts` fails when a **new page** is neither public nor private.

## 5. Sitemap

1. `/sitemap.xml` is an **index** of `/sitemaps/site` and `/sitemaps/restaurants-N`.
2. Each restaurant file holds **200 restaurants**, with at most **240 dishes** each. That stays below the limit of 50,000 addresses.
3. **`lastmod`** is the real time of the last change. It is left out when it is not known.
4. Files are made on request and kept by the CDN for **5 minutes**.

## 6. Structured data

1. Used: **Restaurant**, **Menu**, **MenuSection**, **MenuItem**, **Offer**, **PostalAddress**, **GeoCoordinates**, **OpeningHoursSpecification**, **BreadcrumbList**, **Organization**, **WebSite**, **SoftwareApplication**, **FAQPage**.
2. Only entered facts are published. **Unclear opening hours** are left out.
3. **Ratings are never published** as structured data. Google does not accept a business's own reviews of itself.
4. Valid markup is not the same as a **rich result**:
   1. FAQ results are no longer shown by Google.
   2. SoftwareApplication results need real ratings, which the site does not have.
5. All text is **escaped**, so an owner's words cannot end the script.

## 7. Names and printed QR codes

1. Earlier names are kept in `Restaurant.alertThresholds.formerSlugs` (at most **20**).
2. A name in use, once used or reserved **cannot be taken** by another restaurant.
3. Old page links answer **308**. Old API calls are answered **without a redirect**, so an open table keeps ordering.
4. A **restore** keeps the names of the restaurant it is restored into, and never adopts another restaurant's.

## 8. Storage

Settings are kept in the existing JSON column `Restaurant.alertThresholds` under `seo`. **No migration is needed**, and restaurants without settings use the defaults.

## 9. Languages

1. The site's own pages are in **English**.
2. Urdu names and descriptions get **`lang="ur"`** and **`dir="rtl"`** where they appear.
3. There is **no hreflang**, because no page exists in two languages at two addresses.

## 10. Custom domains later

1. Today all restaurants share one site address, `NEXT_PUBLIC_SITE_URL`.
2. To give a restaurant its own domain:
   1. Store the **verified domain** for the restaurant.
   2. Let `absoluteUrl()` take the restaurant's domain.
   3. Redirect the shared address to the domain with **308**, page by page.
   4. Keep **`/r/...`** and **`/api/public/r/...`** working on the shared domain, because they are printed on tables.
   5. Serve a **separate sitemap** on that domain.
