# SEO and Google Search Console Setup

## 1. Settings on the server

| Name | Needed | Meaning |
| --- | --- | --- |
| **`NEXT_PUBLIC_SITE_URL`** | Yes, in production | The one public address, such as `https://yourdomain.com` |
| **`GOOGLE_SITE_VERIFICATION`** | No | The code from Search Console, without the HTML around it |

1. Without `NEXT_PUBLIC_SITE_URL`, the site uses `SITE_URL`, then `NEXT_PUBLIC_APP_URL`, then the **production address from Vercel**.
2. **`localhost`** is ignored in production.
3. **Redeploy** after changing a value.

## 2. Google Search Console

The system cannot do these steps for you.

1. Open [Search Console](https://search.google.com/search-console) and add a property:
   1. **Domain** for your own domain (verify with a DNS record).
   2. **URL prefix** for a `vercel.app` address (verify with the HTML tag).
2. For the HTML tag, copy only the **content** value into `GOOGLE_SITE_VERIFICATION` in Vercel, and redeploy.
3. Press **Verify**.
4. Open **Sitemaps** and submit `sitemap.xml`.
5. Use **URL Inspection** on the home page, one feature page and one restaurant page.
6. Look at **Pages** again after a few days. Listing takes time and is **never guaranteed**.

## 3. What a restaurant can do

Open **Settings > SEO & Search Visibility**.

1. **Public profile:** the page with menu, prices, hours and contact.
2. **Show in search engines:** when off, pages keep working but ask not to be listed.
3. **Description, kind of food, city, area:** used in titles and on the page.
4. **Title and description:** automatic, or your own words.
5. **Picture, Google Maps, Instagram, Facebook.**
6. **Public web address** (owner only): old links and **printed QR codes keep working**.
7. **SEO health:** how complete the information is. It is **not** a Google position.

## 4. Moving to a new domain

1. Add the domain in Vercel and make it the **primary** one.
2. Let Vercel redirect the old domain with **308**.
3. Set `NEXT_PUBLIC_SITE_URL` to the new address and redeploy.
4. Add the new property in Search Console and use **Change of Address** (only for domains you own).
5. Keep the old domain active, because **printed QR codes** use it.

## 5. Check after each deployment

Replace the address with your own.

1. `https://yourdomain.com/robots.txt` names the right sitemap.
2. `https://yourdomain.com/sitemap.xml` lists only your domain.
3. The source of a restaurant page has the right **canonical** address.
4. `/restaurants/not-a-real-name` answers **404**.
5. `/login` sends **`x-robots-tag: noindex, nofollow`**.
6. Test a page with the [Rich Results Test](https://search.google.com/test/rich-results) and share a link in WhatsApp.
