import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { prisma } from "@/lib/prisma";
import { createDeliveryOrder, createDeliveryOrderSchema } from "@/services/delivery.service";
import type { OrgActor } from "@/services/organization/context";
import { findBranches, findInput, type FoundBranches } from "@/services/organization/routing.service";
import { act, addBranch, clearOrgs, createOrg, signIn } from "./organization-world";

const GUJRAT = { lat: 32.5731, lng: 74.0789 }, LAHORE = { lat: 31.4697, lng: 74.4006 };
let boss: OrgActor, slug: string, gujrat: string, lahore: string;
const dishes: Record<string, { karahi: string; tea: string }> = {};
const ask = (input: object) => findBranches(slug, findInput.parse(input));
const row = (found: FoundBranches, branchId: string) => found.rows.find((r) => r.id === branchId)!;
const open = { openingTime: "00:00", closingTime: "23:59", openingDays: "Mon - Sun" };

before(async () => {
  const org = await createOrg("route");
  gujrat = org.restaurant.id;
  lahore = await addBranch(org.actor, "Lahore", "LHE-01", { status: "ACTIVE" });
  boss = await signIn(org.owner.id);
  slug = boss.organization.slug;
  for (const [id, at, price] of [[gujrat, GUJRAT, 1000], [lahore, LAHORE, 1200]] as const) {
    await prisma.restaurant.update({ where: { id }, data: open });
    await prisma.branch.update({ where: { restaurantId: id }, data: { latitude: at.lat, longitude: at.lng, status: "ACTIVE" } });
    await prisma.deliveryConfig.upsert({ where: { restaurantId: id }, create: { restaurantId: id, pickupLat: at.lat, pickupLng: at.lng, settings: {} }, update: { pickupLat: at.lat, pickupLng: at.lng } });
    await prisma.deliverySettings.upsert({ where: { restaurantId: id }, create: { restaurantId: id, defaultFee: 100, minOrderAmount: 0 }, update: { defaultFee: 100, minOrderAmount: 0 } });
    await prisma.deliveryZone.create({ data: { restaurantId: id, name: "City", kind: "RADIUS", centerLat: at.lat, centerLng: at.lng, radiusKm: 15, baseFee: 100, includedKm: 2, perKm: 30 } });
    const category = await prisma.menuCategory.create({ data: { restaurantId: id, name: "Food" } });
    const dish = async (name: string, basePrice: number) => (await prisma.menuItem.create({ data: { restaurantId: id, categoryId: category.id, name, basePrice } })).id;
    dishes[id] = { karahi: await dish("Karahi", price), tea: await dish(id === gujrat ? "Gujrat Tea" : "Lahore Tea", 100) };
  }
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

/** An online order that waits for the branch to accept it. */
async function waitingOrder(items: { menuItemId: string; quantity: number }[]) {
  const delivery = await createDeliveryOrder(gujrat, boss.userId, createDeliveryOrderSchema.parse({ customerName: "Hina", customerPhone: "+923001234567", deliveryAddress: "House 5, Model Town", area: "Model Town", point: LAHORE, items, feeChange: { fee: 100, reason: "Test order" } }));
  await prisma.order.update({ where: { id: delivery.orderId }, data: { status: "PENDING_APPROVAL", approvedAt: null, approvedById: null } });
  return delivery;
}

describe("finding a branch", () => {
  it("recommends the branch that delivers to the address", async () => {
    const found = await ask({ point: { lat: 31.48, lng: 74.41 } });
    assert.equal(found.recommended, lahore);
    assert.equal(found.rows[0].id, lahore);
    assert.ok(row(found, lahore).ok && row(found, lahore).fee >= 100);
    assert.match(row(found, gujrat).problem!, /outside our delivery area/);
    assert.equal((await ask({ point: GUJRAT })).recommended, gujrat);
  });

  it("works without a location and recommends nothing it cannot check", async () => {
    const found = await ask({ mode: "DELIVERY" });
    assert.equal(found.recommended, null);
    assert.equal(found.rows.length, 2);
    await prisma.deliveryZone.create({ data: { restaurantId: lahore, name: "DHA", kind: "AREA", localities: ["DHA Phase 5"], baseFee: 150, includedKm: 0, perKm: 0 } });
    const named = await ask({ area: "dha phase 5" });
    assert.equal(named.recommended, lahore);
    assert.equal(row(named, lahore).fee, 150);
  });

  it("leaves out closed, full and empty branches and says why", async () => {
    const near = { point: { lat: 31.48, lng: 74.41 } };
    const problem = async () => row(await ask(near), lahore).problem;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    await prisma.branch.update({ where: { restaurantId: lahore }, data: { holidays: [{ date: today, name: "Eid" }] } });
    assert.match((await problem())!, /Eid/);
    await prisma.branch.update({ where: { restaurantId: lahore }, data: { holidays: [] } });
    await prisma.menuItem.updateMany({ where: { restaurantId: lahore }, data: { isAvailable: false } });
    assert.match((await problem())!, /Nothing on the menu/);
    await prisma.menuItem.updateMany({ where: { restaurantId: lahore }, data: { isAvailable: true } });

    const before = row(await ask(near), lahore).minutes;
    const orders = Array.from({ length: 5 }, () => ({ restaurantId: lahore, orderNumber: `W-${randomUUID().slice(0, 8)}`, status: "PREPARING" as const, orderType: "TAKEAWAY" as const, subtotal: 1, totalAmount: 1 }));
    await prisma.order.createMany({ data: orders });
    assert.equal(row(await ask(near), lahore).minutes, before + 10, "a busy kitchen takes longer");
    await act(boss, "settings", "rules", { routing: { maxWaiting: 5 } });
    const full = await ask(near);
    assert.match(row(full, lahore).problem!, /kitchen is full/);
    assert.equal(full.recommended, null);
    await act(boss, "settings", "rules", { routing: { maxWaiting: 0 } });
    await prisma.order.deleteMany({ where: { restaurantId: lahore } });
    assert.doesNotMatch(JSON.stringify(full), /waiting|riders/i, "internal figures are not public");
  });

  it("is hidden when the owner hides the page", async () => {
    await act(boss, "settings", "rules", { publicPage: false });
    await assert.rejects(ask({}), /not found/);
    await act(boss, "settings", "rules", { publicPage: true });
  });
});

describe("moving an order to another branch", () => {
  it("opens it there once and cancels it here", async () => {
    const delivery = await waitingOrder([{ menuItemId: dishes[gujrat].karahi, quantity: 2 }]);
    const preview = await act<{ missing: string[]; dishes: { price: number }[] }>(boss, "routing", "preview", { deliveryId: delivery.id, toId: lahore });
    assert.deepEqual([preview.missing, preview.dishes.map((d) => d.price)], [[], [1200]]);
    await assert.rejects(act(boss, "routing", "move", { deliveryId: delivery.id, toId: lahore, reason: "Nearer branch" }), (error: { issues?: { message: string }[] }) => /Ask the customer/.test(error.issues![0].message));
    const move = () => act<{ id: string }>(boss, "routing", "move", { deliveryId: delivery.id, toId: lahore, reason: "Nearer branch", customerAgreed: true });
    const results = await Promise.allSettled([move(), move()]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const there = await prisma.order.findMany({ where: { restaurantId: lahore, status: { not: "CANCELLED" } }, include: { items: true } });
    assert.equal(there.length, 1);
    assert.deepEqual([there[0].items[0].menuItemId, Number(there[0].items[0].unitPrice), there[0].items[0].quantity], [dishes[lahore].karahi, 1200, 2]);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: delivery.orderId } })).status, "CANCELLED");
    assert.equal(await prisma.organizationEvent.count({ where: { kind: "ORDERS", branchId: { in: [gujrat, lahore] } } }), 2);
  });

  it("never moves paid, accepted or impossible orders", async () => {
    const move = (deliveryId: string) => act(boss, "routing", "move", { deliveryId, toId: lahore, reason: "Nearer branch", customerAgreed: true });
    const only = await waitingOrder([{ menuItemId: dishes[gujrat].tea, quantity: 1 }]);
    await assert.rejects(move(only.id), /does not offer: Gujrat Tea/);
    const paid = await waitingOrder([{ menuItemId: dishes[gujrat].karahi, quantity: 1 }]);
    await prisma.payment.create({ data: { restaurantId: gujrat, orderId: paid.orderId, amount: 1, totalPaid: 1, method: "CARD", status: "SUCCEEDED" } });
    await assert.rejects(move(paid.id), /is paid/);
    const accepted = await waitingOrder([{ menuItemId: dishes[gujrat].karahi, quantity: 1 }]);
    await prisma.order.update({ where: { id: accepted.orderId }, data: { status: "APPROVED" } });
    await assert.rejects(move(accepted.id), /already accepted/);
    const other = await createOrg("other");
    await assert.rejects(act(other.actor, "routing", "move", { deliveryId: only.id, toId: lahore, reason: "Steal it", customerAgreed: true }), /not found/);
  });
});
