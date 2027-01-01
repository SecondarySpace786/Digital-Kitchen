# SEO Testing Guide

Use a **disposable local database**. Never the live one.

## 1. Automatic tests

1. **Rules:** `pnpm test` runs `tests/seo.test.ts` (titles, visibility, escaping, opening hours, addresses, sitemap, private pages, restore).
2. **Database:** `tests/integration/seo.itest.ts` needs `BACKUP_TEST_DATABASE_URL` and covers two restaurants, hiding, renaming, simultaneous visitors and the demo.

## 2. By hand, on a production build

1. **Publish:** fill in the settings, save, and open the profile. Title, text and price are new at once.
2. **Hide:** switch **Public profile** off. The profile answers 404 and leaves the sitemap. Ordering links still work.
3. **Rename:** change the address, then open an **old QR link**. The table menu opens.
4. **Dish:** delete a dish and open its old page. It answers 404.
5. **Urdu:** use an Urdu name. It is shown from right to left and is not cut in the preview.
6. **No JavaScript:** the profile and feature pages can still be read.
7. **Staff:** only people who may change **settings** can edit. Only the **owner** can change the address.
8. **Demo:** the settings can be tried. Its pages are always noindex.

## 3. Crawler view

```powershell
curl.exe -s -A "Googlebot" http://localhost:3000/restaurants/your-name
```

The **title**, **canonical**, **robots** and **og:image** tags must all be inside `<head>`.
