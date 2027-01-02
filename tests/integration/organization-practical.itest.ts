import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { guestCookieName } from "@/lib/guest-access";
import { ORG_ROLE_KEYS } from "@/lib/organization/roles";
import { guestOrderSchema, guestReviewSchema } from "@/lib/validations/guest";
import { NO_REWARDS } from "@/lib/validations/pos";
import { placeLabel } from "@/lib/order-place";
import { prisma } from "@/lib/prisma";
import { createPublicBooking, createPublicBookingSchema } from "@/services/booking.service";
import { identityCookieName } from "@/services/cx/identity.service";
import { cxReady } from "@/services/cx/ready";
import { screenReview } from "@/services/cx/review-complaint.service";
import { joinGuestVisit, placeGuestOrder, submitGuestReview } from "@/services/guest.service";
import { RESOURCES } from "@/services/organization";
import type { OrgActor } from "@/services/organization/context";
import { forgetNeighbours } from "@/services/organization/people.service";
import { submitSale } from "@/services/pos/sale.service";
import { createPublicDeliveryOrder, createPublicDeliveryOrderSchema } from "@/services/public-delivery.service";
import { act, addBranch, addPerson, clearOrgs, createOrg, prove, read, sessionOf, signIn } from "./organization-world";

const PRICES = { "Gujrat Main": 1200, "Lahore DHA": 1450, Islamabad: 1600 } as const;
const CITIES = { "Gujrat Main": [32.5742, 74.0754], "Lahore DHA": [31.47, 74.4], Islamabad: [33.69, 73.05], Gujranwala: [32.16, 74.19], Sialkot: [32.49, 74.53] } as const;
type City = keyof typeof CITIES;
const cities = Object.keys(CITIES) as City[];
const SECRET = "the rider was rude and the pizza was raw";

let boss: OrgActor, ownerId: string, warehouse: string, stranger: Awaited<ReturnType<typeof createOrg>>, strangerBranch: string;
const branch = {} as Record<City, string>;
const slugOf = async (id: string) => (await prisma.restaurant.findUniqueOrThrow({ where: { id } })).slug;
const pizzaAt = async (id: string) => prisma.menuItem.findFirstOrThrow({ where: { restaurantId: id, name: "Chicken Pizza" } });
const tableAt = async (id: string) => prisma.table.findFirstOrThrow({ where: { restaurantId: id, number: "T-01" } });
const phone = () => `+92302${String(Math.floor(1e6 + Math.random() * 8e6))}`;

/** One guest's browser: the cookies that the website gave it. */
class Browser {
  private cookies = new Map<string, string>();
  read = (name: string) => this.cookies.get(name);
  async scan(restaurantId: string) {
    const table = await tableAt(restaurantId);
    this.keep(table.id, (await joinGuestVisit(await slugOf(restaurantId), table.qrCodeToken, undefined, this.read)).pass);
    return table;
  }
  keep(tableId: string, pass: { value: string } | null) { if (pass) this.cookies.set(guestCookieName(tableId), pass.value); }
  async signIn(restaurantId: string, contact: string) {
    const proof = await prove(restaurantId, "PHONE", contact);
    this.cookies.set(identityCookieName(restaurantId), proof.token);
    return proof.customerId!;
  }
}
const line = (menuItemId: string) => ({ menuItemId, quantity: 1, modifierIds: [] });

const channels = {
  async qr(city: City, guest = new Browser()) {
    const table = await guest.scan(branch[city]);
    const { order, pass } = await placeGuestOrder(await slugOf(branch[city]), table.qrCodeToken, guestOrderSchema.parse({ items: [line((await pizzaAt(branch[city])).id)], requestId: randomUUID() }), guest.read);
    guest.keep(table.id, pass);
    return order.id;
  },
  async delivery(city: City, guest = new Browser(), contact = phone()) {
    const [lat, lng] = CITIES[city];
    return (await createPublicDeliveryOrder(await slugOf(branch[city]), createPublicDeliveryOrderSchema.parse({
      customerName: "Sana Malik", customerPhone: contact, houseNumber: "5", street: "Main Road", area: "Centre", city, point: { lat, lng }, requestId: randomUUID(), items: [line((await pizzaAt(branch[city])).id)],
    }), guest.read)).orderId;
  },
  async till(city: City, orderType: "TAKEAWAY" | "DINE_IN", customerId?: string) {
    const { orderIds } = await submitSale((await sessionOf(ownerId, branch[city])) as never, {
      action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [], cashReceived: 0,
      draft: { orderType, ...(orderType === "DINE_IN" && { tableId: (await tableAt(branch[city])).id }), guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, identityChecked: true, notes: "", items: [line((await pizzaAt(branch[city])).id)], customerId },
    } as never);
    return orderIds[0];
  },
};
const orderOf = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true, table: true } });
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Notices of a till sale follow the sale in the background, so that they never hold up the cashier. */
async function eventually<T>(look: () => Promise<T[]>) {
  for (let tries = 0; tries < 50; tries += 1) {
    const found = await look();
    if (found.length) return found;
    await pause(100);
  }
  return [];
}
const CARE = /complain|extra care|returning/i;
const freeTables = () => prisma.table.updateMany({ where: { restaurantId: { in: Object.values(branch) } }, data: { status: "AVAILABLE" } });

before(async () => {
  process.env.AUTH_SECRET ??= "integration-test-only";
  await cxReady();
  const org = await createOrg("practical");
  ownerId = org.owner.id;
  branch["Gujrat Main"] = org.restaurant.id;
  boss = org.actor;
  for (const [i, city] of cities.entries()) {
    if (!branch[city]) branch[city] = await addBranch(boss, city, `BR-${i}`, { region: city === "Islamabad" ? "Capital" : "Punjab" });
    boss = await signIn(ownerId);
    const [latitude, longitude] = CITIES[city], id = branch[city];
    await prisma.restaurant.update({ where: { id }, data: { openingTime: "00:00", closingTime: "23:59", openingDays: "Mon - Sun", taxRate: 0, serviceChargeRate: 0 } });
    await prisma.branch.update({ where: { restaurantId: id }, data: { latitude, longitude, city } });
    await prisma.deliveryConfig.upsert({ where: { restaurantId: id }, create: { restaurantId: id, pickupLat: latitude, pickupLng: longitude, settings: {} }, update: { pickupLat: latitude, pickupLng: longitude } });
    await prisma.deliverySettings.upsert({ where: { restaurantId: id }, create: { restaurantId: id, defaultFee: 100, minOrderAmount: 0 }, update: { defaultFee: 100, minOrderAmount: 0 } });
    await prisma.deliveryZone.create({ data: { restaurantId: id, name: "City", kind: "RADIUS", centerLat: latitude, centerLng: longitude, radiusKm: 15, baseFee: 100, includedKm: 2, perKm: 30 } });
    await prisma.table.create({ data: { restaurantId: id, number: "T-01", capacity: 4 } });
  }
  warehouse = await addBranch(boss, "Central Warehouse", "WHS-01", { kind: "WAREHOUSE" });
  stranger = await createOrg("unrelated");
  strangerBranch = await addBranch(stranger.actor, "Unrelated Two", "UN-02");

  const main = branch["Gujrat Main"];
  const category = await prisma.menuCategory.create({ data: { restaurantId: main, name: "Pizza" } });
  await prisma.menuItem.create({ data: { restaurantId: main, categoryId: category.id, name: "Chicken Pizza", basePrice: 1200 } });
  boss = await signIn(ownerId);
  await act(boss, "menu", "apply", { kind: "PUBLISH", branchIds: cities.slice(1).map((c) => branch[c]), title: "First menu" });
  const dishId = (await pizzaAt(main)).id;
  for (const city of ["Lahore DHA", "Islamabad"] as const) await act(boss, "menu", "override", { branchId: branch[city], dishId, basePrice: PRICES[city] });
  await act(boss, "settings", "rules", { customers: { shared: true, complaintAlerts: true } });
  forgetNeighbours();
  boss = await signIn(ownerId);
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("one dish, three prices", () => {
  for (const city of Object.keys(PRICES) as (keyof typeof PRICES)[]) {
    test(`Chicken Pizza costs ${PRICES[city]} in ${city} on every channel`, async () => {
      await freeTables();
      const ids = { qr: await channels.qr(city), delivery: await channels.delivery(city), takeaway: await channels.till(city, "TAKEAWAY"), table: await channels.till(city, "DINE_IN") };
      for (const [channel, id] of Object.entries(ids)) {
        const order = await orderOf(id);
        assert.equal(Number(order.items[0].unitPrice), PRICES[city], channel);
        assert.equal(order.restaurantId, branch[city], channel);
        assert.match(order.orderNumber, /^ORD-[1-9][0-9]{5}$/, channel);
        const label = placeLabel(order.orderType, order.table?.number);
        assert.equal(label, { qr: "Table T-01", table: "Table T-01", delivery: "Delivery", takeaway: "Takeaway" }[channel]);
      }
    });
  }

  test("a new head office price reaches branches that never chose their own, and no old order", async () => {
    const old = await prisma.orderItem.findMany({ where: { order: { restaurantId: { in: Object.values(branch) } } }, select: { id: true, unitPrice: true } });
    await prisma.menuItem.update({ where: { id: (await pizzaAt(branch["Gujrat Main"])).id }, data: { basePrice: 1300 } });
    await act(boss, "menu", "apply", { kind: "PUBLISH", branchIds: cities.slice(1).map((c) => branch[c]), title: "New price" });
    const now = Object.fromEntries(await Promise.all(cities.map(async (c) => [c, Number((await pizzaAt(branch[c])).basePrice)])));
    assert.deepEqual(now, { "Gujrat Main": 1300, "Lahore DHA": 1450, Islamabad: 1600, Gujranwala: 1300, Sialkot: 1300 });
    for (const item of old) assert.equal(Number((await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } })).unitPrice), Number(item.unitPrice));
  });

  test("Table T-01 is a different table in every branch", async () => {
    await freeTables();
    await channels.qr("Sialkot");
    assert.equal((await tableAt(branch.Sialkot)).status, "OCCUPIED");
    assert.equal((await tableAt(branch.Gujranwala)).status, "AVAILABLE");
    const gujranwala = await tableAt(branch.Gujranwala);
    await assert.rejects(joinGuestVisit(await slugOf(branch.Sialkot), gujranwala.qrCodeToken, undefined, new Browser().read), "a code of one branch opens nothing under another branch");
  });
});

describe("a bad review in Gujrat is known in Lahore", () => {
  const contact = phone();
  let here: string;
  const notices = (restaurantId: string) => prisma.staffAlert.findMany({ where: { restaurantId, endedAt: null } });
  const quiet = () => prisma.staffAlert.deleteMany({ where: { restaurantId: branch["Lahore DHA"] } });

  before(async () => {
    await freeTables();
    const guest = new Browser();
    here = await guest.signIn(branch["Gujrat Main"], contact);
    const orderId = await channels.qr("Gujrat Main", guest);
    const table = await tableAt(branch["Gujrat Main"]);
    const { review } = await submitGuestReview(await slugOf(branch["Gujrat Main"]), table.qrCodeToken, guestReviewSchema.parse({ rating: 1, comment: SECRET, orderId, requestId: randomUUID() }), guest.read);
    await screenReview(review.id);
  });

  test("the review opens one complaint at its own branch", async () => {
    const found = await prisma.complaint.findMany({ where: { customerId: here } });
    assert.deepEqual(found.map((c) => c.restaurantId), [branch["Gujrat Main"]]);
  });

  const arrivals: Record<string, (guest: Browser, customerId: string) => Promise<unknown>> = {
    "scans a table": (guest) => channels.qr("Lahore DHA", guest),
    "orders a delivery": (guest) => channels.delivery("Lahore DHA", guest, contact),
    "books a table": async (guest) => createPublicBooking(await slugOf(branch["Lahore DHA"]), createPublicBookingSchema.parse({
      type: "RESERVATION", guestName: "Sana Malik", guestPhone: contact, partySize: 2, reservedFor: new Date(Date.now() + 31 * 3_600_000).toISOString().slice(0, 16),
    }), guest.read),
    "buys at the till": (_, customerId) => channels.till("Lahore DHA", "DINE_IN", customerId),
    "takes food away": (_, customerId) => channels.till("Lahore DHA", "TAKEAWAY", customerId),
  };
  for (const [name, arrive] of Object.entries(arrivals)) {
    test(`staff are told when the guest ${name}`, async () => {
      await freeTables();
      await quiet();
      const guest = new Browser();
      const customerId = await guest.signIn(branch["Lahore DHA"], contact);
      assert.notEqual(customerId, here, "each branch keeps its own record");
      await arrive(guest, customerId);
      const told = await eventually(async () => (await notices(branch["Lahore DHA"])).filter((a) => CARE.test(a.title + a.message)));
      const text = JSON.stringify(told.map((a) => [a.title, a.message]));
      assert.ok(told.length, "nobody was told");
      assert.doesNotMatch(text, new RegExp(SECRET), "private words stay in Gujrat");
    });
  }

  test("a guest without any contact raises no alert", async () => {
    await freeTables();
    await quiet();
    await channels.qr("Lahore DHA");
    await pause(500);
    assert.deepEqual((await notices(branch["Lahore DHA"])).filter((a) => CARE.test(a.title + a.message)), []);
  });

  test("another organization learns nothing", async () => {
    await prove(strangerBranch, "PHONE", contact);
    assert.deepEqual(await notices(strangerBranch), []);
    assert.deepEqual(await notices(stranger.restaurant.id), []);
  });
});

describe("every role against every head office screen", () => {
  const screens = Object.keys(RESOURCES).map((name) => [name, name === "sheet" ? "page=overview&tab=summary&period=today" : ""] as const);
  const open = async (actor: OrgActor, name: string, query: string) => read(actor, name, query).then((value) => JSON.stringify(value), (error: { status?: number; statusCode?: number; message: string }) => {
    assert.match(String(error.status ?? error.statusCode), /^40[034]$/, `${name}: ${error.message}`);
    return null;
  });

  for (const key of ORG_ROLE_KEYS) {
    test(key, async () => {
      const scoped = key !== "ORGANIZATION_OWNER" && key !== "HEAD_OFFICE_ADMIN";
      const person = await addPerson(branch.Sialkot, `${key} Person`, "WAITER");
      await prisma.organizationGrant.create({ data: { organizationId: boss.organization.id, userId: person.id, role: key, scope: scoped ? "BRANCHES" : "ALL", branchIds: scoped ? [branch.Sialkot] : [] } as never });
      const actor = await signIn(person.id, branch.Sialkot);
      const foreign = [stranger.restaurant.id, strangerBranch, stranger.organizationId];
      let opened = 0;
      for (const [name, query] of screens) {
        const text = await open(actor, name, query);
        if (!text) continue;
        opened += 1;
        for (const id of foreign) assert.ok(!text.includes(id), `${name} shows another organization`);
      }
      if (!scoped) assert.ok(opened > 5);
      await assert.rejects(signIn(person.id, strangerBranch), /REFUSED/);
      if (scoped) await assert.rejects(signIn(person.id, branch.Islamabad), /REFUSED/, "a branch outside the grant stays closed");
      await prisma.organizationGrant.updateMany({ where: { userId: person.id }, data: { revokedAt: new Date() } });
      await assert.rejects(signIn(person.id, warehouse), /REFUSED/, "the next request after the right ended is refused");
    });
  }
});
