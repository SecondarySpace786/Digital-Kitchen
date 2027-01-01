import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCanonicalUrl,
  buildRestaurantJsonLd,
  buildRestaurantSeoMetadata,
  evaluateRestaurantSeoHealth,
  PRIVATE_DISALLOW_PATHS,
} from "../lib/seo/engine";

test("buildCanonicalUrl strips trailing slashes and stays clean", () => {
  assert.equal(buildCanonicalUrl("/features/restaurant-pos/").endsWith("/features/restaurant-pos"), true);
});

test("buildRestaurantSeoMetadata generates accurate title, description and robots directives", () => {
  const meta = buildRestaurantSeoMetadata({
    name: "Royal Cafe",
    slug: "royal-cafe",
    seo: {
      publicProfileEnabled: true,
      allowIndexing: true,
      autoGenerate: true,
      city: "Gujrat",
    },
  });
  assert.equal(meta.title, "Royal Cafe Gujrat | Menu, Prices and Online Ordering");
  assert.ok(String(meta.description).includes("Royal Cafe"));
  assert.deepEqual(meta.robots, { index: true, follow: true });

  const privateMeta = buildRestaurantSeoMetadata({
    name: "Hidden Bistro",
    slug: "hidden-bistro",
    seo: { publicProfileEnabled: false, allowIndexing: false },
  });
  assert.deepEqual(privateMeta.robots, { index: false, follow: false });
});

test("PRIVATE_DISALLOW_PATHS blocks dashboard, APIs, auth and QR token routes", () => {
  assert.ok(PRIVATE_DISALLOW_PATHS.includes("/dashboard"));
  assert.ok(PRIVATE_DISALLOW_PATHS.includes("/r/"));
  assert.ok(PRIVATE_DISALLOW_PATHS.includes("/delivery/track/"));
  assert.ok(PRIVATE_DISALLOW_PATHS.includes("/api/"));
});

test("buildRestaurantJsonLd and evaluateRestaurantSeoHealth reflect real data only", () => {
  const ld = buildRestaurantJsonLd({
    name: "Royal Cafe",
    slug: "royal-cafe",
    phone: "+923001234567",
    address: "Model Town",
    seo: { city: "Gujrat", cuisines: ["Pakistani", "BBQ"] },
  });
  assert.equal(ld["@type"], "Restaurant");
  assert.equal(ld.name, "Royal Cafe");
  assert.equal("aggregateRating" in ld, false);

  const health = evaluateRestaurantSeoHealth({
    name: "Royal Cafe",
    description: "Authentic Pakistani cuisine and BBQ in Gujrat with online ordering.",
    address: "Model Town",
    phone: "+923001234567",
    openingTime: "11:00",
    closingTime: "23:00",
    logoUrl: "https://example.com/logo.png",
    seo: {
      publicProfileEnabled: true,
      allowIndexing: true,
      autoGenerate: true,
      customTitle: "",
      customDescription: "",
      cuisines: ["Pakistani"],
      city: "Gujrat",
      area: "Model Town",
      googleMapsUrl: "",
      socialImageUrl: "",
      instagramUrl: "",
      facebookUrl: "",
    },
  });
  assert.equal(health.checklistScore, 100);
});
