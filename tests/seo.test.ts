import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { planRestore } from "@/lib/backup/plan";
import { dishIdOf, dishPath, readPublicPath, slugProblem } from "@/lib/seo/addresses";
import { restoreSettings, sharePictureIn } from "@/lib/seo/backup";
import { PLATFORM_FEATURES } from "@/lib/seo/features";
import { seoHealth } from "@/lib/seo/health";
import { dishJsonLd, platformJsonLd, restaurantJsonLd, serializeJsonLd, type DishFacts, type VenueFacts } from "@/lib/seo/json-ld";
import { languageOf } from "@/lib/seo/language";
import { dishMetadata, pageMetadata, restaurantMetadata } from "@/lib/seo/metadata";
import { openDays, openingHoursSpecification } from "@/lib/seo/opening-hours";
import { noindexHeaders, PRIVATE_PATHS } from "@/lib/seo/private-paths";
import { DEFAULT_SEO_SETTINGS, parseSeoSettings, seoChangeSchema } from "@/lib/seo/settings";
import { absoluteUrl, getSiteUrl } from "@/lib/seo/site";
import { sitemapIndexXml, sitemapXml } from "@/lib/seo/sitemap-xml";
import { shorten } from "@/lib/seo/text";
import { dishIsWorthListing, searchablePages, type VisibilityFacts } from "@/lib/seo/visibility";
import robots from "@/app/robots";

const SITE = "https://site.example";
const ADDRESS_VARIABLES = ["NEXT_PUBLIC_SITE_URL", "SITE_URL", "NEXT_PUBLIC_APP_URL", "VERCEL_PROJECT_PRODUCTION_URL"];
const env = process.env as Record<string, string | undefined>;

beforeEach(() => {
  for (const name of ADDRESS_VARIABLES) delete env[name];
  env.NEXT_PUBLIC_SITE_URL = SITE;
  env.NODE_ENV = "test";
});

const venue = (change: Partial<VenueFacts> = {}): VenueFacts => ({
  name: "Royal Cafe", slug: "royal-cafe", description: null, logoUrl: null, coverImageUrl: null, phone: null, address: null, currency: "PKR",
  openingTime: null, closingTime: null, openingDays: null, location: null, onlineBookingEnabled: true, seo: DEFAULT_SEO_SETTINGS, ...change,
});
const dish = (change: Partial<DishFacts> = {}): DishFacts => ({
  id: "d1", name: "Chicken Karahi", description: null, price: 1450, imageUrl: null, available: true, isVegetarian: false, isVegan: false, isGlutenFree: false, ...change,
});
const facts = (change: Partial<VisibilityFacts> = {}): VisibilityFacts => ({
  seo: { publicProfileEnabled: true, allowIndexing: true }, isDemo: false, dishCount: 3, deliveryEnabled: true, onlineBookingEnabled: true, publicReviewsEnabled: true, reviewCount: 2, ...change,
});
const restaurantOf = (data: unknown) => (data as { "@graph": Record<string, unknown>[] })["@graph"][0];

test("the site address follows the settings, and is never a made-up domain", () => {
  assert.equal(getSiteUrl(), SITE);
  env.NEXT_PUBLIC_SITE_URL = "www.cafe.example/";
  assert.equal(getSiteUrl(), "https://www.cafe.example");
  env.NEXT_PUBLIC_SITE_URL = "http://cafe.example";
  assert.equal(getSiteUrl(), "https://cafe.example");
  delete env.NEXT_PUBLIC_SITE_URL;
  env.NODE_ENV = "production";
  env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  env.VERCEL_PROJECT_PRODUCTION_URL = "my-project.vercel.app";
  assert.equal(getSiteUrl(), "https://my-project.vercel.app");
});

test("canonical addresses have no trailing slash", () => {
  assert.equal(absoluteUrl("/"), SITE);
  assert.equal(absoluteUrl("/features/restaurant-pos/"), `${SITE}/features/restaurant-pos`);
});

test("only the site's own data interface is closed to crawlers, so private pages can answer noindex", () => {
  const { rules, sitemap } = robots();
  assert.deepEqual([rules].flat()[0].disallow, ["/api/"]);
  assert.equal(sitemap, `${SITE}/sitemap.xml`);
});

test("every page that is not public is marked noindex", () => {
  const PUBLIC = ["/", "/features", "/features/[slug]", "/restaurants/[slug]", "/restaurants/[slug]/menu/[dish]", "/delivery/[slug]", "/book/[slug]", "/reviews/[slug]", "/branches/[slug]"];
  const pages = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => `/${file.split(path.sep).slice(0, -1).filter((part) => !part.startsWith("(")).join("/")}`);
  const covered = (page: string) => PRIVATE_PATHS.some((pattern) => (pattern.endsWith("/:path*") ? `${page}/`.startsWith(`${pattern.slice(0, -7)}/`) : page === pattern));
  for (const page of pages) assert.equal(covered(page), !PUBLIC.includes(page), page);
  assert.deepEqual(noindexHeaders(false).map((rule) => rule.source), ["/:path*"]);
});

test("one rule decides what may be listed", () => {
  assert.deepEqual(searchablePages(facts()), { profile: true, delivery: true, book: true, reviews: true });
  for (const change of [{ isDemo: true }, { dishCount: 0 }, { seo: { publicProfileEnabled: false, allowIndexing: true } }, { seo: { publicProfileEnabled: true, allowIndexing: false } }]) {
    assert.deepEqual(Object.values(searchablePages(facts(change))), [false, false, false, false]);
  }
  assert.equal(searchablePages(facts({ onlineBookingEnabled: false })).book, false);
  assert.equal(searchablePages(facts({ reviewCount: 0 })).reviews, false);
  assert.equal(dishIsWorthListing({ description: " ", imageUrl: null }), false);
});

test("each page of a restaurant has its own title, description and address", () => {
  const source = venue({ seo: { ...DEFAULT_SEO_SETTINGS, city: "Gujrat", cuisines: ["BBQ"] } });
  const pages = (["profile", "delivery", "book", "reviews"] as const).map((page) => restaurantMetadata(page, source, true));
  for (const key of ["title", "description"] as const) assert.equal(new Set(pages.map((page) => JSON.stringify(page[key]))).size, 4, key);
  assert.deepEqual(pages.map((page) => page.alternates?.canonical), ["/restaurants/", "/delivery/", "/book/", "/reviews/"].map((root) => `${SITE}${root}royal-cafe`));
  assert.deepEqual(pages[0].title, { absolute: "Royal Cafe, Gujrat | Menu and Prices" });
  assert.deepEqual(restaurantMetadata("profile", source, false).robots, { index: false, follow: true });
});

test("the owner's own words are used on the profile only, and only when they are switched on", () => {
  const own = { ...DEFAULT_SEO_SETTINGS, customTitle: "Best karahi in town", customDescription: "Our own words." };
  const titleOf = (page: "profile" | "book", autoGenerate: boolean) => restaurantMetadata(page, venue({ seo: { ...own, autoGenerate } }), true).title;
  assert.deepEqual(titleOf("profile", false), { absolute: "Best karahi in town" });
  assert.deepEqual(titleOf("profile", true), { absolute: "Royal Cafe | Menu and Prices" });
  assert.deepEqual(titleOf("book", false), { absolute: "Book a Table at Royal Cafe" });
});

test("long names stay readable, and Urdu is never cut inside a letter", () => {
  const long = "The Very Long Restaurant Name That Goes On And On For Nearly One Hundred Letters In Total Yes";
  const title = restaurantMetadata("profile", venue({ name: long }), true).title as { absolute: string };
  assert.ok(title.absolute.length <= 65 && title.absolute.endsWith("…"), title.absolute);
  const urdu = "لاہوری ذائقہ ریستوران میں خوش آمدید، یہاں ہر روز تازہ کھانا بنتا ہے۔ ".repeat(6);
  const short = shorten(urdu, 160);
  assert.ok(short.length <= 161 && urdu.startsWith(short.slice(0, -1)));
  assert.equal(shorten("👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦", 2), "👨‍👩‍👧‍👦…");
  assert.deepEqual(languageOf("شاہی کیفے"), { lang: "ur", dir: "rtl" });
  assert.deepEqual(languageOf("Royal Cafe"), {});
});

test("previews always have a full-size picture that social networks can show", () => {
  const imageOf = (change: Partial<VenueFacts>) => (restaurantMetadata("profile", venue(change), true).openGraph!.images as { url: string; width: number }[])[0];
  assert.equal(imageOf({}).url, `${SITE}/og/tableos.png`);
  assert.equal(imageOf({ coverImageUrl: "/demo/cover.svg", logoUrl: "/uploads/logo.png" }).url, `${SITE}/uploads/logo.png`);
  assert.equal(imageOf({ coverImageUrl: "https://res.cloudinary.com/x/image/upload/v1/a.webp" }).url, "https://res.cloudinary.com/x/image/upload/c_fill,g_auto,w_1200,h_630,f_jpg,q_auto/v1/a.webp");
  assert.equal(imageOf({}).width, 1200);
});

test("words from owners cannot break out of structured data", () => {
  const text = serializeJsonLd(restaurantJsonLd(venue({ name: `</script><script>alert("1")</script>\u2028` }), []));
  assert.ok(!/[<>\u2028]/.test(text));
  assert.equal(restaurantOf(JSON.parse(text)).name, `</script><script>alert("1")</script>\u2028`);
});

test("structured data holds only what the restaurant really entered", () => {
  const empty = JSON.parse(serializeJsonLd(restaurantJsonLd(venue(), [])));
  assert.deepEqual(Object.keys(restaurantOf(empty)).sort(), ["@id", "@type", "acceptsReservations", "menu", "name", "url"]);
  const full = restaurantOf(JSON.parse(serializeJsonLd(restaurantJsonLd(
    venue({ address: "1 Example Road", openingTime: "18:00", closingTime: "03:00", openingDays: "Mon - Sun", location: { lat: 32.5, lng: 74.1 }, seo: { ...DEFAULT_SEO_SETTINGS, city: "Gujrat", cuisines: ["BBQ"] } }),
    [{ name: "Karahi", dishes: [dish(), dish({ id: "d2", price: 900, available: false })] }],
  ))));
  assert.deepEqual(full.address, { "@type": "PostalAddress", streetAddress: "1 Example Road", addressLocality: "Gujrat" });
  assert.deepEqual(full.geo, { "@type": "GeoCoordinates", latitude: 32.5, longitude: 74.1 });
  assert.equal(full.priceRange, "PKR 900-1450");
  assert.doesNotMatch(JSON.stringify([full, platformJsonLd("x")]), /aggregateRating|ratingValue|"review"/, "no ratings are published");
  const offers = (full.hasMenu as { hasMenuSection: { hasMenuItem: { offers: { price: string; availability: string } }[] }[] }).hasMenuSection[0].hasMenuItem.map(({ offers }) => offers);
  assert.deepEqual(offers.map(({ price, availability }) => [price, availability]), [["1450.00", "https://schema.org/InStock"], ["900.00", "https://schema.org/SoldOut"]]);
  assert.equal(dishJsonLd(venue(), dish()).offers.priceCurrency, "PKR");
});

test("opening hours are published only when they are clear", () => {
  assert.deepEqual(openDays("Mon - Wed"), ["Monday", "Tuesday", "Wednesday"]);
  assert.deepEqual(openDays("Sat to Mon"), ["Monday", "Saturday", "Sunday"]);
  assert.deepEqual(openDays("Tue, Thu & Sunday"), ["Tuesday", "Thursday", "Sunday"]);
  assert.equal(openDays("Daily")?.length, 7);
  for (const unclear of ["", null, "Weekdays mostly", "Mon - Fri - Sun", "M"]) assert.equal(openDays(unclear), null);
  const hours = (openingTime: string, closingTime: string) => openingHoursSpecification({ openingTime, closingTime, openingDays: "Mon" })?.[0];
  assert.deepEqual([hours("18:00", "03:00")?.opens, hours("18:00", "03:00")?.closes], ["18:00", "03:00"]);
  assert.deepEqual([hours("09:00", "09:00")?.opens, hours("09:00", "09:00")?.closes], ["00:00", "23:59"]);
  assert.equal(hours("9 am", "11 pm"), undefined);
  assert.equal(openingHoursSpecification({ openingTime: "09:00", closingTime: "23:00", openingDays: null }), undefined);
});

test("dish addresses survive any name", () => {
  const path = dishPath("royal-cafe", { id: "abc1", name: "Chicken Karahi (Half) & Naan!" });
  assert.equal(path, "/restaurants/royal-cafe/menu/chicken-karahi-half-naan--abc1");
  assert.equal(dishPath("royal-cafe", { id: "abc1", name: "چکن کڑاہی" }), "/restaurants/royal-cafe/menu/abc1");
  for (const segment of ["chicken-karahi--abc1", "abc1", "old-name--abc1"]) assert.equal(dishIdOf(segment), "abc1");
  assert.equal(dishIdOf("karahi--r1-m1"), "r1-m1");
  assert.match(String(dishMetadata(venue(), dish({ description: "Cooked fresh." }), true).description), /^Chicken Karahi at Royal Cafe for PKR.1,450\.00\. Cooked fresh\.$/);
});

test("public addresses are recognised, and nothing else is", () => {
  assert.deepEqual(readPublicPath("/r/royal-cafe/t/abc"), { root: "/r", slug: "royal-cafe", rest: "/t/abc", api: false });
  assert.deepEqual(readPublicPath("/api/public/r/royal-cafe/t/abc/orders"), { root: "/api/public/r", slug: "royal-cafe", rest: "/t/abc/orders", api: true });
  for (const other of ["/", "/dashboard", "/delivery/track/o1", "/restaurants", "/api/orders", "/rider/x", "/book/%E0%A4%A"]) assert.equal(readPublicPath(other), null, other);
});

test("an address must be readable and must not be one of the system's own words", () => {
  assert.equal(slugProblem("royal-cafe"), null);
  for (const bad of ["ab", "admin", "track", "x".repeat(61)]) assert.ok(slugProblem(bad), bad);
});

test("links are checked before they are published", () => {
  const ok = (change: object) => seoChangeSchema.safeParse(change).success;
  assert.ok(ok({ googleMapsUrl: "https://maps.app.goo.gl/abc", instagramUrl: "https://www.instagram.com/cafe", facebookUrl: "https://m.facebook.com/cafe", socialImageUrl: "/uploads/a.png" }));
  assert.ok(ok({ googleMapsUrl: "https://www.google.com.pk/maps/place/x", instagramUrl: "", customTitle: "" }));
  for (const bad of [
    { googleMapsUrl: "javascript:alert(1)" }, { googleMapsUrl: "https://google.com/search?q=x" }, { googleMapsUrl: "https://google.com.evil.example/maps" }, { instagramUrl: "https://evil.example/instagram.com" },
    { facebookUrl: "http://facebook.com/x" }, { socialImageUrl: "//evil.example/a.png" }, { socialImageUrl: "https://x.example/a.svg" }, { customTitle: "x".repeat(71) }, { cuisines: Array(9).fill("a") },
  ]) assert.ok(!ok(bad), JSON.stringify(bad));
});

test("missing or damaged settings fall back one by one", () => {
  for (const empty of [null, undefined, [], "x", {}, { seo: null }]) assert.deepEqual(parseSeoSettings(empty), DEFAULT_SEO_SETTINGS);
  const parsed = parseSeoSettings({ seo: { city: "Gujrat", allowIndexing: false, googleMapsUrl: "javascript:alert(1)", cuisines: ["BBQ", "bbq", "Naan"] } });
  assert.deepEqual([parsed.city, parsed.allowIndexing, parsed.googleMapsUrl, parsed.cuisines], ["Gujrat", false, "", ["BBQ", "Naan"]]);
});

test("the health score is the share of checks that passed", () => {
  const health = seoHealth(venue(), facts({ dishCount: 0 }), { dishes: 0, withPicture: 0, withDescription: 0 });
  assert.equal(health.passed, health.checks.filter((check) => check.passed).length);
  assert.equal(health.score, Math.round((health.passed / health.total) * 100));
  assert.deepEqual(health.checks.filter((check) => check.required && !check.passed).map((check) => check.id), ["menu"]);
});

test("sitemaps are escaped, and leave out dates that are not known", () => {
  const xml = sitemapXml([{ url: `${SITE}/a?x=1&y=<2>` }, { url: `${SITE}/b`, changedAt: new Date("2026-05-01T10:00:00Z") }]);
  assert.ok(xml.includes("<loc>https://site.example/a?x=1&amp;y=&lt;2&gt;</loc></url>"));
  assert.ok(xml.includes("<lastmod>2026-05-01T10:00:00.000Z</lastmod>"));
  assert.match(sitemapIndexXml([{ url: SITE }]), /^<\?xml[^]*<sitemapindex[^]*<sitemap><loc>/);
});

test("feature pages are complete, different from each other and linked together", () => {
  for (const key of ["slug", "title", "heading", "description", "intro"] as const) assert.equal(new Set(PLATFORM_FEATURES.map((feature) => feature[key])).size, PLATFORM_FEATURES.length, key);
  const questions = PLATFORM_FEATURES.flatMap((feature) => feature.faqs.map((faq) => faq.question));
  assert.equal(new Set(questions).size, questions.length);
  for (const feature of PLATFORM_FEATURES) {
    assert.ok(feature.title.length <= 60, feature.title);
    assert.ok(feature.description.length >= 100 && feature.description.length <= 165, `${feature.slug}: ${feature.description.length}`);
    assert.equal(feature.related.length, 3);
    for (const other of feature.related) assert.ok(other !== feature.slug && PLATFORM_FEATURES.some(({ slug }) => slug === other), other);
    assert.ok(PLATFORM_FEATURES.some(({ related }) => related.includes(feature.slug)), `${feature.slug} is linked from no other feature`);
  }
});

test("a page never publishes an address with a query", () => {
  assert.equal(pageMetadata({ title: "a", description: "b", path: "/features" }).alternates?.canonical, `${SITE}/features`);
});

test("a restore keeps the addresses on printed QR codes and never takes over another restaurant's", () => {
  const present = { formerSlugs: ["old-name"], seo: { city: "Gujrat" }, orders: 1 };
  assert.deepEqual(restoreSettings({ orders: 2 }, present), { seo: { city: "Gujrat" }, orders: 2, formerSlugs: ["old-name"] });
  assert.deepEqual(restoreSettings({ seo: { city: "Lahore" }, formerSlugs: ["someone-else"] }, {}), { seo: { city: "Lahore" } });
  assert.equal(restoreSettings(null, null), null);

  const plan = planRestore({
    incoming: { Restaurant: [{ id: "r9", name: "Cafe", alertThresholds: { formerSlugs: ["someone-else"], seo: { socialImageUrl: "https://x.example/a.png" } } }] },
    current: { Restaurant: [{ id: "r1", name: "Cafe", alertThresholds: present }] },
    restaurantId: "r1", mode: "complete", modules: new Set(), foreign: true, confirmPaymentDestinations: false, keepContactDetails: false,
    occupied: { ids: {}, email: new Set(), qrCodeToken: new Set(), providerEventId: new Set(), receiptNumber: new Set(), riderCode: new Set(), cardToken: new Set() },
    resolveImage: () => "https://x.example/restored.png", now: new Date(),
  });
  const saved = plan.steps.find((step) => step.model === "Restaurant")!.update[0].data.alertThresholds as Record<string, unknown>;
  assert.deepEqual(saved.formerSlugs, ["old-name"]);
  assert.equal(sharePictureIn(saved), "https://x.example/restored.png");
});
