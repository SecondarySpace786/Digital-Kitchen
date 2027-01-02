import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { NO_REWARDS, type SubmitInput } from "@/lib/validations/pos";
import { openPlannedBranches } from "@/services/organization/branches.service";
import type { OrgActor } from "@/services/organization/context";
import { checkOrganization } from "@/services/organization/health.service";
import { runDueMenuUpdates } from "@/services/organization/menu.service";
import { runDueStaffMoves } from "@/services/organization/staff.service";
import type { PosActor } from "@/services/pos/context";
import { syncOfflineSale } from "@/services/offline/offline-sale.service";
import { submitSale } from "@/services/pos/sale.service";
import { branchPages } from "@/services/seo/sitemap.service";
import { act, addBranch, addPerson, clearOrgs, createOrg, read, sell, sessionOf, signIn } from "./organization-world";

let org: Awaited<ReturnType<typeof createOrg>>, other: Awaited<ReturnType<typeof createOrg>>;
let owner: OrgActor;
let main: string, lahore: string, dishId: string;

const branch = (restaurantId: string) => prisma.branch.findUniqueOrThrow({ where: { restaurantId }, include: { restaurant: true } });
const dishAt = (restaurantId: string, name = "Karahi") => prisma.menuItem.findFirstOrThrow({ where: { restaurantId, name } });
const price = async (restaurantId: string) => Number((await dishAt(restaurantId)).basePrice);
const again = async () => { owner = await signIn(org.owner.id); };

before(async () => {
  org = await createOrg("branches");
  other = await createOrg("neighbour");
  main = org.restaurant.id;
  const category = await prisma.menuCategory.create({ data: { restaurantId: main, name: "Curry" } });
  dishId = (await prisma.menuItem.create({ data: { restaurantId: main, categoryId: category.id, name: "Karahi", basePrice: 1000 } })).id;
  await prisma.table.create({ data: { restaurantId: main, number: "901", capacity: 4 } });
  await prisma.ingredient.create({ data: { restaurantId: main, name: "Rice", baseUnit: "g", purchaseUnit: "kg", averageCost: 0.3 } });
  await sell(main, { total: 500 });
  await again();
  lahore = await addBranch(owner, "Lahore", "LHR-01", { copyFrom: main, copy: ["menu", "recipes", "stations", "tables", "ingredients"] });
  await again();
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("branches", () => {
  test("a copied branch gets the set-up and none of the history", async () => {
    assert.equal(await price(lahore), 1000);
    const [orders, payments, customers, batches, tables] = await Promise.all([
      prisma.order.count({ where: { restaurantId: lahore } }), prisma.payment.count({ where: { restaurantId: lahore } }), prisma.customer.count({ where: { restaurantId: lahore } }),
      prisma.ingredientBatch.count({ where: { restaurantId: lahore } }), prisma.table.findMany({ where: { restaurantId: lahore } }),
    ]);
    assert.deepEqual([orders, payments, customers, batches], [0, 0, 0, 0]);
    const source = await prisma.table.findMany({ where: { restaurantId: main } });
    assert.ok(tables.length && !tables.some((t) => source.some((s) => s.qrCodeToken === t.qrCodeToken)), "every table has its own QR code");
  });

  test("codes are unique in one organization and free in another", async () => {
    await assert.rejects(addBranch(owner, "Copy", "lhr-01"), /already used/);
    await addBranch(other.actor, "Lahore", "LHR-01");
  });

  test("closing, suspending and archiving follow rules, and nothing is deleted", async () => {
    const id = await addBranch(owner, "Kasur", "KSR-01");
    await again();
    await sell(id, { total: 100, status: "PREPARING" });
    await act(owner, "branches", "status", { id, status: "SUSPENDED" });
    assert.equal((await branch(id)).restaurant.isActive, false);
    await assert.rejects(sessionOf(org.owner.id, id), /REFUSED/, "a suspended branch cannot be opened");
    await assert.rejects(act(owner, "branches", "status", { id, status: "ARCHIVED" }), /Finish these first: 1 open orders/);
    await prisma.order.updateMany({ where: { restaurantId: id }, data: { status: "COMPLETED" } });
    await act(owner, "branches", "status", { id, status: "ARCHIVED" });
    assert.equal(await prisma.order.count({ where: { restaurantId: id } }), 1);
    await assert.rejects(act(owner, "branches", "status", { id: main, status: "SUSPENDED" }), /main branch/);
    await assert.rejects(act(owner, "branches", "status", { id: other.restaurant.id, status: "CLOSED" }));
  });

  test("a planned branch opens on its own day", async () => {
    const day = new Date(Date.now() + 5 * 86_400_000);
    const id = await addBranch(owner, "Multan", "MUL-01", { opensOn: day.toISOString().slice(0, 10) });
    await openPlannedBranches();
    assert.equal((await branch(id)).status, "SCHEDULED");
    await openPlannedBranches(new Date(day.getTime() + 86_400_000));
    assert.equal((await branch(id)).status, "ACTIVE");
    await again();
  });
});

describe("people", () => {
  test("a regional manager reaches the region, a temporary one only until the last day", async () => {
    await act(owner, "branches", "update", { id: lahore, region: "Central" });
    await again();
    const person = await addPerson(main, "Sana", "WAITER");
    await act(owner, "staff", "assign", { userId: person.id, role: "REGIONAL_MANAGER", scope: "REGION", region: "central" });
    const seat = await sessionOf(person.id, lahore);
    assert.equal(seat.role, "MANAGER");
    assert.equal((await sessionOf(person.id, main)).role, "WAITER", "at home the own job counts");
    const grant = await prisma.organizationGrant.findFirstOrThrow({ where: { userId: person.id } });
    await prisma.organizationGrant.update({ where: { id: grant.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await assert.rejects(sessionOf(person.id, lahore), /REFUSED/);
  });

  test("nobody hands out more than they have, and the last owner stays", async () => {
    const admin = await addPerson(main, "Admin", "MANAGER"), waiter = await addPerson(main, "Waiter", "WAITER");
    await act(owner, "staff", "assign", { userId: admin.id, role: "HEAD_OFFICE_ADMIN", scope: "ALL" });
    const actor = await signIn(admin.id);
    await assert.rejects(act(actor, "staff", "assign", { userId: waiter.id, role: "ORGANIZATION_OWNER", scope: "ALL" }));
    await assert.rejects(act(actor, "staff", "assign", { userId: admin.id, role: "BRANCH_MANAGER", scope: "BRANCHES", branchIds: [main] }), /own access/);
    await assert.rejects(act(actor, "staff", "assign", { userId: other.owner.id, role: "CASHIER", scope: "ALL" }), "another organization's people are out of reach");
    const own = await prisma.organizationGrant.findFirstOrThrow({ where: { userId: org.owner.id, role: "ORGANIZATION_OWNER", revokedAt: null } });
    await assert.rejects(act(owner, "staff", "revoke", { id: own.id }));
    await assert.rejects(signIn(other.owner.id, main), /REFUSED/);
  });

  test("moving somebody keeps their history where it happened and waits for an open shift", async () => {
    const person = await addPerson(main, "Bilal", "CASHIER");
    const shift = await prisma.staffShift.create({ data: { userId: person.id, restaurantId: main, clockInAt: new Date(Date.now() - 3_600_000) } });
    await assert.rejects(act(owner, "staff", "move", { userId: person.id, toId: lahore, role: "CASHIER" }), /clocked in/);
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    assert.deepEqual(await act(owner, "staff", "move", { userId: person.id, toId: lahore, role: "CASHIER", effectiveOn: tomorrow }), { planned: true });
    await prisma.staffShift.update({ where: { id: shift.id }, data: { clockOutAt: new Date() } });
    await runDueStaffMoves(new Date(Date.now() + 3 * 86_400_000));
    const moved = await prisma.user.findUniqueOrThrow({ where: { id: person.id } });
    assert.equal(moved.restaurantId, lahore);
    assert.ok(moved.sessionsRevokedAt, "every device signs in again");
    assert.equal((await prisma.staffShift.findUniqueOrThrow({ where: { id: shift.id } })).restaurantId, main);
  });
});

describe("shared menu and settings", () => {
  test("a local price survives publishing, and old orders keep what was paid", async () => {
    const sold = await sell(lahore, { total: 1000, dish: await dishAt(lahore) });
    await act(owner, "menu", "override", { branchId: lahore, dishId, basePrice: 1200 });
    await prisma.menuItem.update({ where: { id: dishId }, data: { basePrice: 1100, description: "New" } });
    const publish = { kind: "PUBLISH", branchIds: [lahore], title: "Spring" };
    const preview = await act<{ total: number }>(owner, "menu", "preview", publish);
    assert.ok(preview.total > 0);
    assert.equal((await dishAt(lahore)).description, null, "a preview changes nothing");
    await act(owner, "menu", "apply", publish);
    assert.deepEqual([await price(lahore), (await dishAt(lahore)).description], [1200, "New"]);
    await act(owner, "menu", "apply", { kind: "RESTORE", branchIds: [lahore], dishIds: [dishId], title: "" });
    assert.equal(await price(lahore), 1100);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: sold.id }, include: { items: true } });
    assert.equal(Number(order.items[0].unitPrice), 1000);
  });

  test("a planned price change runs once, at its time", async () => {
    const applyAt = new Date(Date.now() + 3_600_000);
    await act(owner, "menu", "schedule", { kind: "PRICE", mode: "PERCENT", value: 10, rounding: 1, branchIds: [main, lahore], dishIds: [dishId], applyAt, title: "Plus ten" });
    await runDueMenuUpdates(owner.organization.id);
    assert.equal(await price(lahore), 1100);
    const later = new Date(applyAt.getTime() + 1000);
    await Promise.all([runDueMenuUpdates(owner.organization.id, later), runDueMenuUpdates(owner.organization.id, later)]);
    assert.deepEqual([await price(main), await price(lahore)], [1210, 1210]);
  });

  test("shared settings reach the branches, and money accounts never do", async () => {
    await prisma.restaurant.update({ where: { id: main }, data: { taxRate: 16, bankIban: "PK-MAIN" } });
    await act(owner, "settings", "share", { modes: { tax: "LOCKED", payments: "SHARED" }, sourceId: main });
    const row = await branch(lahore);
    assert.equal(Number(row.restaurant.taxRate), 16);
    assert.equal(row.restaurant.bankIban, null);
    await assert.rejects(act(owner, "branches", "update", { id: lahore, taxRate: 5 }), /Head office decides/);
    await act(owner, "branches", "update", { id: lahore, acceptedPaymentMethods: ["CASH"] });
    await act(owner, "settings", "share", { modes: { payments: "SHARED" }, sourceId: main });
    assert.deepEqual((await branch(lahore)).restaurant.acceptedPaymentMethods, ["CASH"], "a branch's own choice is not overwritten");
    await act(owner, "settings", "follow", { branchId: lahore, setting: "payments" });
    assert.deepEqual((await branch(lahore)).restaurant.acceptedPaymentMethods, (await branch(main)).restaurant.acceptedPaymentMethods);
    const fresh = await addBranch(await signIn(org.owner.id), "Okara", "OKR-01");
    assert.equal(Number((await branch(fresh)).restaurant.taxRate), 16, "a new branch follows the shared settings");
    await again();
  });
});

describe("till orders", () => {
  const order = (dish: string, tableId: string, total: number): SubmitInput => ({
    action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [{ method: "CASH", amount: total }], cashReceived: total,
    draft: { orderType: "DINE_IN", tableId, guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, notes: "", items: [{ menuItemId: dish, quantity: 1, modifierIds: [] }] },
  });
  const tableAt = async (restaurantId: string) => (await prisma.table.findFirstOrThrow({ where: { restaurantId, number: "901" } })).id;

  test("each branch sells its own dish, at its own price, on its own table and in its own kitchen", async () => {
    await act(owner, "settings", "share", { modes: { tax: "FREE", payments: "FREE" }, sourceId: main });
    await prisma.restaurant.updateMany({ where: { id: { in: [main, lahore] } }, data: { taxRate: 0, serviceChargeRate: 0, acceptedPaymentMethods: ["CASH"] } });
    await act(owner, "menu", "override", { branchId: lahore, dishId, basePrice: 1500 });
    const own = (await dishAt(lahore)).id;
    const [here, there] = [await sessionOf(org.owner.id, main), await sessionOf(org.owner.id, lahore)] as unknown as PosActor[];
    const sold = [[here, main, dishId, await price(main)], [there, lahore, own, 1500]] as const;
    for (const [actor, id, dish, total] of sold) {
      const { orderIds } = await submitSale(actor, order(dish, await tableAt(id), total));
      const row = await prisma.order.findUniqueOrThrow({ where: { id: orderIds[0] }, include: { payments: true, items: { include: { kitchenStation: true } } } });
      assert.match(row.orderNumber, /^ORD-\d{6}$/);
      assert.deepEqual([row.restaurantId, Number(row.totalAmount), row.payments[0].restaurantId], [id, total, id]);
      assert.ok(row.items.every((i) => !i.kitchenStation || i.kitchenStation.restaurantId === id), "the ticket goes to a kitchen of the same branch");
    }
    await assert.rejects(submitSale(there, order(dishId, await tableAt(lahore), 1210)), "a dish of another branch");
    await assert.rejects(submitSale(there, order(own, await tableAt(main), 1500)), "a table of another branch");
  });

  test("a sale saved without internet stays with its branch after switching", async () => {
    const own = (await dishAt(lahore)).id, now = new Date().toISOString();
    const sale = order(own, await tableAt(lahore), 1500);
    const operation = {
      id: sale.requestId, restaurantId: lahore, takenById: org.owner.id, takenByName: "Owner", localReference: "LOCAL-482731", deviceId: "till-1", takenAt: now, sentAt: now, total: 1500, withOffers: false, sale,
      sold: { lines: [{ name: "Karahi", unitPrice: 1500 }], taxRate: 0, serviceRate: 0, deliveryFee: 0 },
    };
    const send = async (branchId: string) => syncOfflineSale((await sessionOf(org.owner.id, branchId)) as unknown as PosActor, { action: "sync", operation });
    const count = () => prisma.order.count({ where: { restaurantId: { in: [main, lahore] } } });
    const before = await count();
    await assert.rejects(send(main), /another restaurant/);
    assert.equal(await count(), before);
    await Promise.all([send(lahore), send(lahore)]);
    assert.equal(await count(), before + 1, "sent twice, recorded once");
  });
});

describe("health and public pages", () => {
  test("an alert is raised once, ends when it is solved, and comes back as news", async () => {
    const org = owner.organization.id, now = new Date();
    await prisma.ingredient.updateMany({ where: { restaurantId: lahore }, data: { reorderLevel: 0 } });
    await prisma.ingredient.createMany({ data: ["A", "B", "C"].map((name) => ({ restaurantId: lahore, name: `Empty ${name}`, baseUnit: "g", purchaseUnit: "kg", reorderLevel: 100 })) });
    await prisma.inventorySettings.upsert({ where: { restaurantId: lahore }, create: { restaurantId: lahore, enabled: true, enabledAt: now }, update: { enabled: true } });
    const stock = () => prisma.organizationAlert.findMany({ where: { organizationId: org, kind: "STOCK", branchId: lahore } });
    await checkOrganization(org, now);
    await checkOrganization(org, now);
    const [alert, ...more] = await stock();
    assert.ok(alert && !alert.endedAt && !more.length);
    await prisma.ingredient.updateMany({ where: { restaurantId: lahore, name: { startsWith: "Empty" } }, data: { isActive: false } });
    await checkOrganization(org, now);
    assert.ok((await stock())[0].endedAt);
    await prisma.ingredient.updateMany({ where: { restaurantId: lahore, name: { startsWith: "Empty" } }, data: { isActive: true } });
    await checkOrganization(org, new Date(now.getTime() + 60_000));
    const [back, ...others] = await stock();
    assert.ok(!back.endedAt && !others.length && back.createdAt > alert.createdAt);
  });

  test("the sitemap lists the branch page only while it is public", async () => {
    const listed = async () => (await branchPages()).filter((p) => p.url.endsWith(`/branches/${owner.organization.slug}`)).length;
    assert.equal(await listed(), 1);
    await act(owner, "settings", "rules", { publicPage: false });
    assert.equal(await listed(), 0);
    const history = await read<{ events?: unknown[]; rows?: unknown[] }>(owner, "history");
    assert.ok((history.events ?? history.rows ?? []).length > 10, "every change is in the history");
  });
});
