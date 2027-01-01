# SEO and Google Search Visibility

**Status:** implemented and tested on local databases. **Not** tested on the live site, and **not** connected to Search Console.

## 1. What was wrong in the first version

1. **Wrong domain:** every canonical address, the sitemap and `robots.txt` named `https://tableos.app`, which is not where the site runs.
2. **Unused code:** restaurant titles, previews and structured data were written but no page used them.
3. **False "found" answers:** wrong restaurant links answered **200**.
4. **Sitemap:** made once at build time, with invented change dates, and silently short when the database failed.
5. **Hidden noindex:** private pages were blocked in `robots.txt`, so crawlers never saw that they must not be listed.
6. **Security:** text in structured data was not escaped, so an owner's words could run as a **script**.
7. **Settings:** Maps, social links, picture and description had no fields, links were not checked, and two saves at once could lose data.

## 2. What exists now

1. **Restaurant profile** `/restaurants/<name>` and **dish pages**, with real data only.
2. Own titles, descriptions, previews and canonical addresses for **profile, ordering, booking, reviews and dishes**.
3. **11 feature pages** with their own text, questions and links.
4. **Sitemap index**, `robots.txt`, **noindex** on all private pages and preview deployments.
5. **Settings screen** with previews, address change and a health check.
6. **Address change** that keeps printed QR codes, open tables and old links working.
7. **Backups** include the sharing picture and never move addresses between restaurants.
8. **Demo** has practice data and is never listed.

## 3. Bugs found while testing, now fixed

1. A quick **double click** saved a settings form twice. This applied to every form that uses the shared settings card.
2. For three seconds after a rename, old links could answer **404**.
3. Plain **Googlebot** got the canonical tag outside `<head>` on two pages.
4. The back link from reviews to the table menu was broken.

## 4. Test results

| Test | Result |
| --- | --- |
| **Unit tests** | 426 of 426 |
| **SEO database tests** | 15 of 15 |
| **HTTP checks on a production build** | 62 of 62, and all 589 listed pages are correct |
| **Browser scenarios** | 16 of 16 |
| **Database without the newer tables** | All public pages work |
| **Database unreachable** | Error answers, never a false 404 or a short sitemap |

## 5. Speed, measured locally

Slowed-down phone (CPU 4x slower, 1.6 Mbit/s, 150 ms delay), median of 3 to 5 visits. These are **lab numbers**, not visitor data. Lighthouse was not available.

| Page | Largest content before | After | Layout shift |
| --- | --- | --- | --- |
| **Home** | 2080 ms | 2204 ms | 0 |
| **Feature page** | 1848 ms | 1812 ms | 0 |
| **Ordering** | 3108 ms | 3108 ms | 0 |
| **Restaurant profile** | new | 1740 ms | 0 |

1. **Ordering** is slower than the target of 2500 ms. It was so before.
2. A tap took about **72 ms** on the profile and feature pages and about **240 ms** on the ordering page (target 200 ms).

## 6. Left to do

1. Set **`NEXT_PUBLIC_SITE_URL`** and follow [SEO_AND_SEARCH_CONSOLE.md](../setup-guides/SEO_AND_SEARCH_CONSOLE.md).
2. Make the **ordering page** faster on slow phones.
3. There are no **CI or pre-commit checks** for lint, types, tests and secrets yet.
