import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { filterSpeed, filterVisit, pageName, SPEED_PAGES, speedSampleRate, VISITOR_PAGES } from "@/lib/insights/reported-pages";

const SITE = "https://tableos.example";
const SECRET = "SYNTHETIC-secret-123";
const visit = (address: string) => filterVisit({ type: "pageview", url: SITE + address });
const speed = (address: string) => filterSpeed({ type: "vital", url: SITE + address, route: address });
const PRIVATE = [
  `/login?callbackUrl=%2Factivate%2F${SECRET}`,
  `/register?email=guest%40example.test`,
  `/forgot-password?email=guest%40example.test`,
  `/reset-password?token=${SECRET}`,
  `/activate/${SECRET}`,
  `/unsubscribe/${SECRET}`,
  `/account/credential`,
  `/staff/synthetic-cafe`,
  `/rider/${SECRET}`,
  `/delivery/track/${SECRET}?key=${SECRET}`,
  `/pos/display`,
  `/admin`,
  `/dashboard/payments?receipt=${SECRET}`,
  `/dashboard/cashier`,
  `/dashboard/finance/transactions`,
  `/dashboard/analytics/profit`,
  `/dashboard/customers?customer=${SECRET}`,
  `/dashboard/customers/complaints?open=${SECRET}`,
  `/dashboard/loyalty?member=${SECRET}`,
  `/dashboard/bookings`,
  `/dashboard/reception`,
  `/dashboard/staff`,
  `/dashboard/security`,
  `/dashboard/settings?section=payments`,
  `/dashboard/orders/${SECRET}`,
  `/r/synthetic-cafe/t/${SECRET}/extra`,
  `/r/synthetic-cafe/t/`,
  `/book//`,
  `/api/auth/session`,
  `/a-page-nobody-listed`,
];

test("private and unknown addresses are never reported", () => {
  for (const address of PRIVATE) {
    assert.equal(visit(address), null, address);
    assert.equal(speed(address), null, address);
  }
});

test("speed is reported by fixed page names only", () => {
  for (const [address, page] of [
    [`/r/synthetic-cafe/t/${SECRET}?pay=${SECRET}#${SECRET}`, "/r/[slug]/t/[token]"],
    [`/r/r/t/t`, "/r/[slug]/t/[token]"],
    [`/r/caf%C3%A9/t/a%2Fb%20${SECRET}/`, "/r/[slug]/t/[token]"],
    [`/book/synthetic-cafe?phone=03001234567`, "/book/[slug]"],
    [`/dashboard/pos?customer=${SECRET}`, "/dashboard/pos"],
    [`/dashboard/delivery?open=${SECRET}`, "/dashboard/delivery"],
    [`/dashboard/orders?q=ORD-${SECRET}`, "/dashboard/orders"],
    [`/dashboard?error=${SECRET}`, "/dashboard"],
  ]) assert.equal(speed(address)?.url, SITE + page, address);
});

test("visitor counts cover public pages only, and never the table menu or a staff screen", () => {
  assert.equal(visit(`/book/synthetic-cafe?phone=03001234567`)?.url, `${SITE}/book/[slug]`);
  assert.equal(visit(`/reviews/synthetic-cafe?token=${SECRET}`)?.url, `${SITE}/reviews/[slug]`);
  assert.equal(visit(`/restaurants/synthetic-cafe?from=${SECRET}`)?.url, `${SITE}/restaurants/[slug]`);
  assert.equal(visit(`/restaurants/synthetic-cafe/menu/karahi-${SECRET}`)?.url, `${SITE}/restaurants/[slug]/menu/[dish]`);
  assert.equal(visit(`/features/restaurant-pos?utm_source=${SECRET}`)?.url, `${SITE}/features/[slug]`);
  assert.equal(visit(`/?ref=${SECRET}#${SECRET}`)?.url, `${SITE}/`);
  for (const address of [`/r/synthetic-cafe/t/${SECRET}`, "/dashboard", "/dashboard/pos"]) assert.equal(visit(address), null, address);
});

test("a fixed name stays the same when it is filtered again", () => {
  for (const pages of [VISITOR_PAGES, SPEED_PAGES]) for (const page of pages) assert.equal(pageName(new URL(SITE + page).pathname, pages), page);
});

test("each filter lets only its own kind of message through", () => {
  const custom = { type: "event", url: `${SITE}/`, payload: { name: "paid", data: { card: SECRET } } };
  assert.equal(filterVisit(custom), null);
  assert.equal(filterSpeed(custom), null);
  assert.equal(filterVisit({ type: "vital", url: `${SITE}/` }), null);
  assert.equal(filterSpeed({ type: "pageview", url: `${SITE}/` }), null);
  assert.equal(filterVisit({ type: "pageview", url: "not an address" }), null);
  assert.equal(filterVisit({ type: "pageview", url: `https://user:${SECRET}@tableos.example/` })?.url, `${SITE}/`);
});

test("only a share of page loads is measured, and guests more often than staff", () => {
  for (const page of SPEED_PAGES) assert.ok(speedSampleRate(page) > 0 && speedSampleRate(page) < 1, page);
  assert.ok(speedSampleRate("/r/[slug]/t/[token]") > speedSampleRate("/dashboard/pos"));
});

test("every listed page exists", () => {
  const app = path.join(process.cwd(), "app");
  const pages = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => `/${file.split(path.sep).slice(0, -1).filter((part) => !part.startsWith("(")).join("/")}`);
  for (const page of [...VISITOR_PAGES, ...SPEED_PAGES]) assert.ok(pages.includes(page), `${page} has no page`);
});

test("statistics are switched on in one place, each with its own filter", () => {
  const files = ["app", "components", "features", "lib"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file)).map((file) => path.join(folder, file)),
  );
  const users = files.filter((file) => /@vercel\/(analytics|speed-insights)/.test(readFileSync(file, "utf8")));
  assert.deepEqual(users.map((file) => file.split(path.sep).join("/")), ["components/insights/VisitorInsights.tsx"]);
  const source = readFileSync(users[0], "utf8");
  assert.match(source, /<Analytics [^>]*beforeSend=\{filterVisit\}/);
  assert.match(source, /<SpeedInsights [^>]*beforeSend=\{filterSpeed\}/);
});

/** Speed statistics name the element a delay happened on by its id, which the address filter cannot see. */
test("element ids contain no record numbers", () => {
  const allowed = ["`${id}-note`", "`caption-${f.id}`", "`tab-${tab.id}`", "`menu-${i + 1}`"];
  const found = ["app", "components", "features"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => [...readFileSync(path.join(folder, file), "utf8").matchAll(/<[a-z]\w*\b[^<>]*?\sid=\{(`[^`]*\$\{[^`]*`|\w+\.id)\}/g)].map(([, id]) => id)),
  );
  assert.deepEqual(found.filter((id) => !allowed.includes(id)), []);
});
