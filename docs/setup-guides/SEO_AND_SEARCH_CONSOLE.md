# SEO & Google Search Console Setup Guide (Phase 09.7)

## Environment Variables
- `NEXT_PUBLIC_SITE_URL` — Your production domain (e.g. `https://yourdomain.com`), used for canonical URLs, `robots.txt`, and `sitemap.xml`. Never set to `localhost` in production.
- `GOOGLE_SITE_VERIFICATION` *(optional)* — Verification token emitted in `<meta name="google-site-verification" ... />`.

## Public vs Private Indexing
- **Indexed:** `/`, `/features`, `/features/*`, and active non-demo restaurants' `/delivery/[slug]`, `/book/[slug]`, `/reviews/[slug]` (when enabled in **Settings → SEO & Search Visibility**).
- **Blocked in `robots.txt`:** `/dashboard/*`, `/admin/*`, `/api/*`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/account/*`, `/activate/*`, `/r/*` (private table QR links), `/delivery/track/*`, `/rider/*`, `/staff/*`, `/pos/*`.

## Google Search Console Submission Steps
1. Open [Google Search Console](https://search.google.com/search-console).
2. Add your production domain property (`NEXT_PUBLIC_SITE_URL`).
3. Verify ownership via DNS TXT record or `GOOGLE_SITE_VERIFICATION` environment variable.
4. Submit your sitemap URL: `https://yourdomain.com/sitemap.xml`.
5. Use **URL Inspection** to confirm `/features` and a published `/delivery/[slug]` page are crawlable and `/dashboard` is disallowed.
