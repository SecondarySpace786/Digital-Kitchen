import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import "./env";
import { dishPath, readPublicPath } from "@/lib/seo/addresses";
import { formerSlugsOf, parseSeoSettings } from "@/lib/seo/settings";
import { searchablePages } from "@/lib/seo/visibility";
import { prisma } from "@/lib/prisma";
import { createBackup, readStoredBackup } from "@/services/backup.service";
import { mergeThresholds } from "@/services/cx/settings.service";
import { createWorkspace as createDemo } from "@/services/demo/workspace.service";
import { registerRestaurantTenant, isRestaurantSlugAvailable } from "@/services/restaurant.service";
import { restoreRequestSchema, runRestore, saveUploadPart } from "@/services/restore.service";
import { changeAddress, currentSlug, findAddress } from "@/services/seo/address.service";
import { combosOnOffer, getPublicMenu, getPublicRating, getPublicVenue } from "@/services/seo/public-profile.service";
import { readSeoSettings, saveSeoSettings } from "@/services/seo/settings.service";
import { restaurantPages, sitemapFiles } from "@/services/seo/sitemap.service";
import { createWorkspace, OWNER_PASSWORD, removeWorkspace } from "./fixture";

process.env.NEXT_PUBLIC_SITE_URL = "https://site.example";
const SITE = "https://site.example";
const run = Date.now().toString(36);
type World = Awaited<ReturnType<typeof makeRestaurant>>;
let a: World, b: World;

async function makeRestaurant(tag: string) {
  const { restaurant, owner } = await createWorkspace(prisma, `${tag}-${run}`);
  const scope = { restaurantId: restaurant.id };
  const category = await prisma.menuCategory.create({ data: { ...scope, name: "Karahi" } });
  const hidden = await prisma.menuCategory.create({ data: { ...scope, name: "Secret", isActive: false } });
  const dish = (name: string, categoryId: string, extra = {}) => prisma.menuItem.create({ data: { ...scope, categoryId, name, basePrice: 1450, description: `${name} of ${tag}`, ...extra } });
  return {
    id: restaurant.id, slug: restaurant.slug, actor: { restaurantId: restaurant.id, userId: owner.id }, owner,
    dish: await dish("Chicken Karahi", category.id), plain: await dish("Plain Rice", category.id, { description: null }),
    soldOut: await dish("Fish", category.id, { isAvailable: false }), hidden: await dish("Hidden", hidden.id),
  };
}

const look = (path: string) => findAddress(readPublicPath(path)!);
async function listed() {
  const files = (await sitemapFiles()).slice(1);
  return (await Promise.all(files.map((_, i) => restaurantPages(i + 1)))).flatMap((pages) => pages ?? []);
}
const listedOf = async (slug: string) => (await listed()).map(({ url }) => url).filter((url) => url.split("/")[4] === slug).map((url) => url.replace(SITE, ""));

before(async () => { [a, b] = [await makeRestaurant("alpha"), await makeRestaurant("beta")]; });
after(async () => { for (const { id } of [a, b]) { await removeWorkspace(prisma, id); } });

test("a restaurant without any search settings works with the defaults", async () => {
  const venue = (await getPublicVenue(a.slug))!;
  assert.deepEqual(venue.seo, parseSeoSettings(null));
  assert.equal(venue.facts.dishCount, 2);
  assert.ok(!("alertThresholds" in venue) && !("demoWorkspace" in venue), "private settings stay on the server");
  assert.equal(await getPublicRating(venue), null);
  assert.equal(searchablePages(venue.facts).reviews, false);
});

test("the public menu leaves out hidden sections and marks what is sold out", async () => {
  const menu = await getPublicMenu(a.id);
  assert.deepEqual(menu.sections.map((section) => section.name), ["Karahi"]);
  assert.deepEqual(Object.fromEntries(menu.sections[0].dishes.map((dish) => [dish.name, dish.available])), { "Chicken Karahi": true, "Plain Rice": true, Fish: false });
});

test("a new price, dish or name is public at once", async () => {
  await getPublicMenu(a.id);
  await prisma.menuItem.update({ where: { id: a.dish.id }, data: { basePrice: 1600 } });
  assert.equal((await getPublicMenu(a.id)).sections[0].dishes.find((dish) => dish.id === a.dish.id)?.price, 1600);
  await prisma.restaurant.update({ where: { id: a.id }, data: { name: "شاہی کیفے & Grill" } });
  assert.equal((await getPublicVenue(a.slug))!.name, "شاہی کیفے & Grill");
});

test("deals appear only while they are valid", async () => {
  const deal = { restaurantId: a.id, comboPrice: 900, originalPrice: 1000 };
  await prisma.comboDeal.createMany({ data: [{ ...deal, name: "Now" }, { ...deal, name: "Over", validUntil: new Date(Date.now() - 1000) }, { ...deal, name: "Off", isActive: false }] });
  assert.deepEqual(combosOnOffer(await getPublicMenu(a.id)).map((combo) => combo.name), ["Now"]);
});

test("the sitemap lists public pages of both restaurants, each once", async () => {
  const urls = (await listed()).map(({ url }) => url);
  assert.equal(new Set(urls).size, urls.length);
  for (const world of [a, b]) {
    assert.deepEqual(await listedOf(world.slug), [`/restaurants/${world.slug}`, `/delivery/${world.slug}`, `/book/${world.slug}`, dishPath(world.slug, world.dish)]);
  }
  const dish = (await listed()).find(({ url }) => url.endsWith(a.dish.id))!;
  assert.equal(dish.changedAt?.getTime(), (await prisma.menuItem.findUniqueOrThrow({ where: { id: a.dish.id } })).updatedAt.getTime());
});

test("hiding one restaurant removes all its pages and leaves the other alone", async () => {
  await saveSeoSettings(a.actor, { allowIndexing: false });
  assert.deepEqual(await listedOf(a.slug), []);
  assert.equal((await listedOf(b.slug)).length, 4);
  assert.deepEqual(await look(`/restaurants/${a.slug}`), { kind: "found" });
  await saveSeoSettings(a.actor, { allowIndexing: true, publicProfileEnabled: false });
  assert.deepEqual(await look(`/restaurants/${a.slug}`), { kind: "missing" });
  assert.deepEqual(await look(`/restaurants/${a.slug}/menu/${a.dish.id}`), { kind: "missing" });
  assert.deepEqual(await look(`/delivery/${a.slug}`), { kind: "found" }, "ordering links go on working");
  await saveSeoSettings(a.actor, { publicProfileEnabled: true });
  assert.equal((await listedOf(a.slug)).length, 4);
});

test("bookings, reviews and an empty or closed restaurant", async () => {
  await prisma.restaurant.update({ where: { id: b.id }, data: { onlineBookingEnabled: false } });
  await prisma.review.create({ data: { restaurantId: b.id, rating: 4 } });
  const pages = await listedOf(b.slug);
  assert.ok(!pages.includes(`/book/${b.slug}`) && pages.includes(`/reviews/${b.slug}`));
  assert.deepEqual(await getPublicRating((await getPublicVenue(b.slug))!), { average: 4, count: 1 });
  await prisma.menuItem.updateMany({ where: { restaurantId: b.id }, data: { isAvailable: false } });
  assert.deepEqual(await listedOf(b.slug), []);
  await prisma.restaurant.update({ where: { id: b.id }, data: { isActive: false } });
  for (const root of ["restaurants", "delivery", "book", "reviews"]) assert.deepEqual(await look(`/${root}/${b.slug}`), { kind: "missing" }, root);
  await prisma.restaurant.update({ where: { id: b.id }, data: { isActive: true, onlineBookingEnabled: true } });
  await prisma.menuItem.updateMany({ where: { restaurantId: b.id, name: { not: "Fish" } }, data: { isAvailable: true } });
});

test("dish addresses: renamed moves, deleted and foreign ones are missing", async () => {
  const good = dishPath(a.slug, a.dish);
  assert.deepEqual(await look(good), { kind: "found" });
  assert.deepEqual(await look(`/restaurants/${a.slug}/menu/old-name--${a.dish.id}`), { kind: "moved", path: good });
  assert.deepEqual(await look(dishPath(a.slug, a.soldOut)), { kind: "found" });
  for (const id of [b.dish.id, a.hidden.id, "nope"]) assert.deepEqual(await look(`/restaurants/${a.slug}/menu/x--${id}`), { kind: "missing" });
});

test("search settings are saved for one restaurant, without losing other settings", async () => {
  await prisma.$transaction((tx) => mergeThresholds(tx, a.id, () => ({ greenMinutes: 7 })));
  await Promise.all([saveSeoSettings(a.actor, { city: "Gujrat" }), saveSeoSettings(a.actor, { cuisines: ["BBQ"], description: "Fresh karahi from the clay oven." }), saveSeoSettings(b.actor, { city: "Lahore" })]);
  const view = await readSeoSettings(a.id);
  assert.deepEqual([view.settings.city, view.settings.cuisines, view.settings.description], ["Gujrat", ["BBQ"], "Fresh karahi from the clay oven."]);
  assert.equal((await readSeoSettings(b.id)).settings.city, "Lahore");
  const { alertThresholds } = await prisma.restaurant.findUniqueOrThrow({ where: { id: a.id } });
  assert.equal((alertThresholds as Record<string, unknown>).greenMinutes, 7);
  assert.ok(await prisma.staffActivityLog.count({ where: { restaurantId: a.id, action: "Changed search visibility settings" } }));
});

test("many visitors of two restaurants at once never get each other's data", async () => {
  await Promise.all(Array.from({ length: 60 }, async (_, i) => {
    const [world, other] = i % 2 ? [a, b] : [b, a];
    const venue = (await getPublicVenue(world.slug))!;
    const text = JSON.stringify([venue, await getPublicMenu(venue.id)]);
    assert.ok(venue.id === world.id && text.includes(world.dish.id) && !text.includes(other.id) && !text.includes(other.dish.id));
  }));
});

test("after a new address, every old link still leads to the restaurant", async () => {
  const old = a.slug, next = `royal-${run}`;
  assert.equal(await changeAddress(a.actor, ` Royal ${run}! `), next);
  a.slug = next;
  for (const rest of [`/r/%/t/token-1`, `/book/%`, `/delivery/%`, `/reviews/%`, `/staff/%`, `/restaurants/%`, `/restaurants/%/menu/x--${a.dish.id}`]) {
    assert.deepEqual(await look(rest.replace("%", old)), { kind: "moved", path: rest.replace("%", next) });
  }
  assert.deepEqual(await look(`/api/public/r/${old}/t/token-1/orders`), { kind: "moved", path: `/api/public/r/${next}/t/token-1/orders` });
  assert.equal(await currentSlug(old), next);
  assert.ok((await listedOf(next)).length === 4 && (await listedOf(old)).length === 0);
  assert.deepEqual((await readSeoSettings(a.id)).settings.city, "Gujrat", "settings stay");
});

test("an address in use, once used or reserved cannot be taken by someone else", async () => {
  const printed = (await readSeoSettings(a.id)).restaurant.formerSlugs[0];
  for (const taken of [a.slug, printed]) {
    await assert.rejects(changeAddress(b.actor, taken), /already used/);
    assert.equal((await isRestaurantSlugAvailable(taken)).available, false);
  }
  for (const bad of ["admin", "ab", "!!!", "شاہی"]) await assert.rejects(changeAddress(b.actor, bad));
  const register = (restaurantSlug: string) => registerRestaurantTenant({ restaurantName: "New place", restaurantSlug, ownerName: "New owner", email: `new-${run}@example.test`, password: "Made-up-pass-1", currency: "PKR", timezone: "Asia/Karachi" } as Parameters<typeof registerRestaurantTenant>[0]);
  await assert.rejects(register(printed), /already/);
  await assert.rejects(register("dashboard"), /used by the system/);
});

test("the owner can go back to an earlier address, and two owners cannot win the same one", async () => {
  const printed = formerSlugsOf((await prisma.restaurant.findUniqueOrThrow({ where: { id: a.id } })).alertThresholds)[0];
  const second = a.slug;
  a.slug = await changeAddress(a.actor, printed);
  assert.equal(a.slug, printed);
  assert.deepEqual((await readSeoSettings(a.id)).restaurant.formerSlugs, [second]);
  const race = await Promise.allSettled([changeAddress(a.actor, `race-${run}`), changeAddress(b.actor, `race-${run}`)]);
  assert.equal(race.filter((result) => result.status === "fulfilled").length, 1);
});

test("restoring an old backup brings settings back and keeps the address and printed QR codes", async () => {
  const c = await makeRestaurant("gamma");
  const actor = { ...c.actor, role: "OWNER" as const };
  const backup = async () => readStoredBackup(c.id, (await createBackup(c.id, { kind: "manual", format: "zip", includeFiles: false })).id);
  const restore = async (file: Uint8Array) => {
    const uploadId = randomBytes(16).toString("hex");
    await saveUploadPart(c.id, uploadId, 0, file);
    await runRestore(actor, restoreRequestSchema.parse({ uploadId, mode: "complete", confirmReplace: true, accountPassword: OWNER_PASSWORD }));
  };
  try {
    const beforeSettings = await backup();
    await saveSeoSettings(c.actor, { city: "Gujrat" });
    const withSettings = await backup();
    const next = await changeAddress(c.actor, `gamma-new-${run}`);
    await saveSeoSettings(c.actor, { city: "Lahore" });

    await restore(beforeSettings);
    assert.equal((await readSeoSettings(c.id)).settings.city, "Lahore", "a backup without search settings leaves them alone");
    await restore(withSettings);
    const view = await readSeoSettings(c.id);
    assert.equal(view.settings.city, "Gujrat");
    assert.deepEqual([view.restaurant.slug, view.restaurant.formerSlugs], [next, [c.slug]]);
    assert.deepEqual(await look(`/r/${c.slug}/t/token-1`), { kind: "moved", path: `/r/${next}/t/token-1` });
  } finally {
    await removeWorkspace(prisma, c.id);
  }
});

test("the demo has settings to practise with and is never listed", async () => {
  const { restaurantId } = await createDemo(b.owner.id);
  const view = await readSeoSettings(restaurantId);
  assert.ok(view.restaurant.isDemo && view.settings.city && view.settings.cuisines.length);
  assert.ok(view.pages.every((page) => !page.searchable));
  assert.ok(!(await listed()).some(({ url }) => url.includes(view.restaurant.slug)));
  await assert.rejects(changeAddress({ restaurantId, userId: b.owner.id }, "another-demo"), /demo/);
  await prisma.restaurant.delete({ where: { id: restaurantId } });
});
