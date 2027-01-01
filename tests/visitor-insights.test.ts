import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { keepPrivate, REPORTED_PAGES, reportedPage } from "@/lib/insights/reported-pages";

const SITE = "https://tableos.example";
const SECRET = "SYNTHETIC-secret-123";
const view = (address: string) => ({ type: "pageview", url: SITE + address });

test("addresses with tokens, codes or records are never reported", () => {
  for (const address of [
    `/reset-password?token=${SECRET}&email=guest%40example.test`,
    `/forgot-password?email=guest%40example.test`,
    `/activate/${SECRET}`,
    `/unsubscribe/${SECRET}`,
    `/account/credential`,
    `/r/synthetic-cafe/t/${SECRET}`,
    `/r/synthetic-cafe/t/${SECRET}?pay=${SECRET}`,
    `/delivery/track/${SECRET}?key=${SECRET}`,
    `/rider/${SECRET}`,
    `/staff/synthetic-cafe`,
    `/pos/display`,
    `/admin`,
    `/dashboard/payments?receipt=${SECRET}`,
    `/dashboard/cashier`,
    `/dashboard/customers?customer=${SECRET}`,
    `/dashboard/customers/complaints?open=${SECRET}`,
    `/dashboard/finance/transactions`,
    `/dashboard/analytics/profit`,
    `/dashboard/settings?section=payments`,
    `/dashboard/staff`,
    `/dashboard/orders/${SECRET}`,
    `/api/auth/session`,
    `/a-page-nobody-listed`,
  ]) {
    assert.equal(keepPrivate(view(address)), null, address);
    assert.equal(keepPrivate({ type: "vital", url: SITE + address, route: address }), null, address);
  }
});

test("listed pages are reported by their fixed name only", () => {
  for (const [address, page] of [
    [`/?ref=${SECRET}#${SECRET}`, "/"],
    [`/login?callbackUrl=%2Factivate%2F${SECRET}`, "/login"],
    [`/book/synthetic-cafe?phone=03001234567`, "/book/[slug]"],
    [`/delivery/synthetic-cafe/`, "/delivery/[slug]"],
    [`/reviews/synthetic-cafe?from=feedback&token=${SECRET}`, "/reviews/[slug]"],
    [`/dashboard/orders?q=ORD-${SECRET}`, "/dashboard/orders"],
    [`/dashboard/marketing?designId=${SECRET}#${SECRET}`, "/dashboard/marketing"],
  ]) {
    assert.deepEqual(keepPrivate(view(address)), { type: "pageview", url: SITE + page });
  }
});

test("a fixed name stays the same when it is filtered again", () => {
  for (const page of REPORTED_PAGES) assert.equal(reportedPage(new URL(SITE + page).pathname), page);
});

test("custom events, sign-in details in the address and broken addresses are not sent", () => {
  assert.equal(keepPrivate({ type: "event", url: `${SITE}/login`, payload: { name: "paid", data: { card: SECRET } } } as { type: string; url: string }), null);
  assert.equal(keepPrivate({ type: "pageview", url: "not an address" }), null);
  assert.equal(keepPrivate({ type: "pageview", url: `https://user:${SECRET}@tableos.example/login` })?.url, `${SITE}/login`);
});

test("every listed page exists, and no listed page has more than a restaurant name in its address", () => {
  const app = path.join(process.cwd(), "app");
  const pages = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => `/${file.split(path.sep).slice(0, -1).filter((part) => !part.startsWith("(")).join("/")}`);
  for (const page of REPORTED_PAGES) {
    assert.ok(pages.includes(page), `${page} has no page`);
    assert.doesNotMatch(page.replace("[slug]", ""), /\[/, page);
  }
});

test("statistics are switched on in one place, always with the filter", () => {
  const files = ["app", "components", "features", "lib"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file)).map((file) => path.join(folder, file)),
  );
  const users = files.filter((file) => /@vercel\/(analytics|speed-insights)/.test(readFileSync(file, "utf8")));
  assert.deepEqual(users.map((file) => file.split(path.sep).join("/")), ["components/insights/VisitorInsights.tsx"]);
  assert.equal(readFileSync(users[0], "utf8").match(/beforeSend=\{keepPrivate\}/g)?.length, 2);
});

/** Speed statistics name the element a delay happened on by its id, which the address filter cannot see. */
test("element ids contain no record numbers", () => {
  const allowed = ["`${id}-note`", "`caption-${f.id}`", "`tab-${tab.id}`"];
  const found = ["app", "components", "features"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => [...readFileSync(path.join(folder, file), "utf8").matchAll(/<[a-z]\w*\b[^<>]*?\sid=\{(`[^`]*\$\{[^`]*`|\w+\.id)\}/g)].map(([, id]) => id)),
  );
  assert.deepEqual(found.filter((id) => !allowed.includes(id)), []);
});
