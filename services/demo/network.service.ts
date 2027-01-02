import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { DEMO_PICKUP } from "@/lib/demo/rides";
import { DEMO_RESTAURANT_NAME } from "@/lib/demo/config";
import { inheritDemo } from "@/lib/demo/sandbox";
import { AppError } from "@/lib/errors";
import { round } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { ensureChart } from "@/services/finance/ledger.service";
import { lockIngredients, receiveStock } from "@/services/inventory/stock.service";
import { organizationActor, type OrgActor } from "@/services/organization/context";
import { RESOURCES } from "@/services/organization";
import { shareIngredients, shareSuppliers } from "@/services/organization/catalogue.service";
import { linkPerson } from "@/services/organization/people.service";
import { createOrganization } from "@/services/organization/setup.service";
import { demoEnv } from "./events";
import { accountId, applyProfile, clearNetwork, ensureAccounts, organizationOf } from "./workspace.service";

type Tx = Prisma.TransactionClient;

interface DemoBranch { code: string; name: string; city: string; region: string; lat: number; lng: number; orders: number; tax: number }
const MAIN = { code: "GJT-01", name: "Gujrat Main Branch", city: "Gujrat", region: "Punjab North", lat: DEMO_PICKUP.lat, lng: DEMO_PICKUP.lng };
export const DEMO_BRANCHES: readonly DemoBranch[] = [
  { code: "LHR-01", name: "Lahore DHA Branch", city: "Lahore", region: "Punjab Central", lat: 31.4697, lng: 74.4075, orders: 260, tax: 5 },
  { code: "ISB-01", name: "Islamabad Branch", city: "Islamabad", region: "Capital", lat: 33.7215, lng: 73.0581, orders: 200, tax: 5 },
  { code: "GRW-01", name: "Gujranwala Branch", city: "Gujranwala", region: "Punjab Central", lat: 32.1877, lng: 74.1945, orders: 140, tax: 5 },
  { code: "SKT-01", name: "Sialkot Branch", city: "Sialkot", region: "Punjab North", lat: 32.4945, lng: 74.5229, orders: 110, tax: 5 },
];
const STORE = { code: "WH-01", name: "Central Warehouse", city: "Gujrat", region: "Punjab North", lat: 32.5801, lng: 74.0912 };
/** Generated phone numbers stay below this, so each branch gets its own block. */
const PHONE_BLOCK = 1_000_000;
const TX = { timeout: 90_000, maxWait: 15_000 };

const act = async <T = unknown>(actor: OrgActor, resource: string, action: string, data: unknown) => RESOURCES[resource].actions![action].run(actor, data) as Promise<T>;

/** The demo owner, as head office sees them. */
export async function demoOwner(mainId: string, seatId = mainId): Promise<OrgActor> {
  const env = await demoEnv(mainId);
  return organizationActor({ ...env.viewer, restaurantId: seatId, organizationId: await organizationOf(mainId) });
}

async function prepareOrganization(mainId: string) {
  return prisma.$transaction(async (tx) => {
    const restaurant = await tx.restaurant.update({ where: { id: mainId }, data: { name: MAIN.name } });
    let organizationId = await organizationOf(mainId, tx);
    if (!organizationId) organizationId = (await createOrganization(tx, restaurant, accountId(mainId, "OWNER")))?.id ?? null;
    if (!organizationId) throw new AppError("The demo branches need the organization database update first.", 503, "NOT_READY");
    await tx.organization.update({ where: { id: organizationId }, data: { name: DEMO_RESTAURANT_NAME, settings: { customers: { shared: true, complaintAlerts: true, complaintDays: 90 }, loyalty: { scope: "ORGANIZATION", branchIds: [] } } } });
    await tx.branch.update({ where: { restaurantId: mainId }, data: { code: MAIN.code, city: MAIN.city, region: MAIN.region, country: "Pakistan", latitude: MAIN.lat, longitude: MAIN.lng, managerId: accountId(mainId, "MANAGER") } });
    return organizationId;
  }, TX);
}

/** An empty place that belongs to the demo. It has its own workspace record, so nothing it sends ever leaves the server. */
async function openPlace(mainId: string, organizationId: string, place: Omit<DemoBranch, "orders" | "tax">, kind: "BRANCH" | "WAREHOUSE") {
  return prisma.$transaction(async (tx) => {
    const { id } = await tx.restaurant.create({ data: { name: place.name, slug: `demo-${place.code.toLowerCase()}-${randomBytes(4).toString("hex")}` } });
    await inheritDemo(tx, mainId, id);
    await applyProfile(tx, id, place.name);
    await ensureAccounts(tx, id, place.city);
    await tx.branch.create({ data: { restaurantId: id, organizationId, code: place.code, kind, city: place.city, region: place.region, country: "Pakistan", latitude: place.lat, longitude: place.lng, managerId: accountId(id, "MANAGER") } });
    if (kind === "WAREHOUSE") {
      await tx.restaurant.update({ where: { id }, data: { onlineBookingEnabled: false, waitlistEnabled: false, publicReviewsEnabled: false, aiMenuEnabled: false } });
      await tx.deliverySettings.update({ where: { restaurantId: id }, data: { isEnabled: false } });
      await tx.financeSettings.create({ data: { restaurantId: id, activatedAt: new Date() } });
      await ensureChart(tx, id);
      await tx.inventorySettings.create({ data: { restaurantId: id, enabled: true, enabledAt: new Date() } });
    }
    return id;
  }, TX);
}

/** Every generated branch starts in Gujrat with the same guests. This moves one to its own city and gives its guests other numbers. */
async function settle(tx: Tx, branchId: string, place: DemoBranch, block: number) {
  const [lat, lng] = [place.lat - DEMO_PICKUP.lat, place.lng - DEMO_PICKUP.lng];
  await tx.restaurant.update({ where: { id: branchId }, data: { name: place.name, address: `12 Example Road, Demo Town, ${place.city} (fictional)` } });
  await tx.$executeRaw`UPDATE "DeliveryConfig" SET "pickupLat" = "pickupLat" + ${lat}, "pickupLng" = "pickupLng" + ${lng} WHERE "restaurantId" = ${branchId}`;
  await tx.$executeRaw`UPDATE "DeliveryZone" SET "centerLat" = "centerLat" + ${lat}, "centerLng" = "centerLng" + ${lng},
    polygon = (SELECT COALESCE(jsonb_agg(jsonb_build_array((p->>0)::float8 + ${lat}, (p->>1)::float8 + ${lng}) ORDER BY n), '[]') FROM jsonb_array_elements(polygon) WITH ORDINALITY AS points(p, n)) WHERE "restaurantId" = ${branchId}`;
  await tx.$executeRaw`UPDATE "DeliveryJob" SET lat = lat + ${lat}, lng = lng + ${lng} WHERE "restaurantId" = ${branchId}`;
  await tx.$executeRaw`UPDATE "DeliveryTrackPoint" SET lat = lat + ${lat}, lng = lng + ${lng} WHERE "restaurantId" = ${branchId}`;
  await tx.$executeRaw`UPDATE "RiderLocation" SET lat = lat + ${lat}, lng = lng + ${lng} WHERE "restaurantId" = ${branchId}`;
  await tx.$executeRaw`UPDATE "Customer" SET phone = '+92000' || lpad((right(phone, 7)::int + ${block * PHONE_BLOCK})::text, 7, '0') WHERE "restaurantId" = ${branchId} AND phone ~ '^[+]92000[0-9]{7}$'`;
  await tx.$executeRaw`UPDATE "Customer" SET email = ${`b${block}.`} || email WHERE "restaurantId" = ${branchId} AND email IS NOT NULL`;
}

const SHARED_GUESTS = 24;
/** Some guests of the main branch also visit others, and proved their number there. */
async function shareGuests(organizationId: string, mainId: string, branches: string[]) {
  const pick = (restaurantId: string) => prisma.customer.findMany({ where: { restaurantId, phone: { not: null }, orders: { some: {} } }, orderBy: [{ totalVisits: "desc" }, { id: "asc" }], take: SHARED_GUESTS, select: { id: true, restaurantId: true, name: true, phone: true } });
  const known = await pick(mainId);
  for (const [i, branchId] of branches.entries()) {
    const own = await pick(branchId);
    await prisma.$transaction(async (tx) => {
      for (const [n, guest] of known.entries()) {
        const copy = own[n];
        if (!copy || n % branches.length > branches.length - 1 - i) continue;
        await tx.customer.update({ where: { id: copy.id }, data: { name: guest.name, phone: guest.phone, email: null } });
        for (const record of [guest, copy]) await linkPerson(tx, organizationId, record, "PHONE", guest.phone!);
      }
    }, TX);
  }
}

/** Dishes, ingredients and suppliers carry the same names in every branch, so they can be joined to the head office list. */
async function joinCatalogue(actor: OrgActor, mainId: string, branches: string[], store: string) {
  const ingredients = (await prisma.ingredient.findMany({ where: { restaurantId: mainId }, select: { id: true } })).map((i) => i.id);
  for (const id of [...branches, store]) await prisma.$transaction(async (tx) => {
    await shareIngredients(tx, actor.organization.id, mainId, id, ingredients);
    await shareSuppliers(tx, actor.organization.id, mainId, id);
  }, TX);
  await act(actor, "menu", "apply", { title: "Main menu", kind: "PUBLISH", branchIds: branches, mode: "KEEP", recipes: false });
  const favourites = await prisma.menuItem.findMany({ where: { restaurantId: mainId, isFeatured: true }, select: { id: true }, take: 4, orderBy: { id: "asc" } });
  await act(actor, "menu", "apply", { title: "Lahore prices", kind: "PRICE", branchIds: [branches[0]], dishIds: favourites.map((d) => d.id), mode: "PERCENT", value: 10, rounding: 10 });
}

async function fillStore(storeId: string) {
  const rows = await prisma.ingredient.findMany({ where: { restaurantId: storeId }, select: { id: true, minimumStock: true, reorderQuantity: true } });
  await prisma.$transaction(async (tx) => {
    const locked = await lockIngredients(tx, storeId, rows.map((r) => r.id));
    for (const [i, row] of rows.entries()) {
      const quantity = round(Math.max(Number(row.reorderQuantity), Number(row.minimumStock) * 4, 10) * 3);
      const expiresAt = new Date(Date.now() + (i % 9 === 0 ? 5 : 90) * 86_400_000);
      await receiveStock(tx, locked.get(row.id)!, { type: "OPENING", quantity, batchNumber: `DEMO-${i + 1}`, expiresAt, reason: "Demo opening stock", userName: "Demo Owner" });
    }
  }, TX);
}

export interface Wanted { id: string; quantity: number }
/** Goods of one place that can be spared, in sensible amounts. */
export async function spare(fromId: string, count: number, skip = 0): Promise<Wanted[]> {
  const rows = await prisma.$queryRaw<{ id: string; free: number }[]>`
    SELECT i.id, (SUM(b.remaining) - i.reserved)::float8 AS free FROM "Ingredient" i JOIN "IngredientBatch" b ON b."ingredientId" = i.id AND b.remaining > 0 AND (b."expiresAt" IS NULL OR b."expiresAt" > now() + interval '1 day')
    WHERE i."restaurantId" = ${fromId} AND i."isActive" GROUP BY i.id HAVING SUM(b.remaining) - i.reserved > 4 ORDER BY i.name OFFSET ${skip} LIMIT ${count}`;
  if (!rows.length) throw new AppError("There is no stock to send. Generate the demo branches again.", 409);
  return rows.map((r) => ({ id: r.id, quantity: Math.max(1, Math.floor(r.free / 4)) }));
}

export async function askForStock(actor: OrgActor, fromId: string, toId: string, items: Wanted[], reason: string) {
  const { id } = await act<{ id: string }>(actor, "transfers", "request", { fromId, toId, reason, items: items.map((i) => ({ ingredientId: i.id, quantity: i.quantity })) });
  return id;
}

const linesOf = (transferId: string) => prisma.stockTransferItem.findMany({ where: { transferId }, orderBy: { id: "asc" } });

/** Approves and sends a request the way two people would. */
export async function sendStock(actor: OrgActor, id: string) {
  const items = (await linesOf(id)).map((l) => ({ itemId: l.id, quantity: Number(l.requested) }));
  await act(actor, "transfers", "approve", { id, items });
  await act(actor, "transfers", "dispatch", { id, driver: "Demo Driver", vehicle: "DEMO-123", items });
  await act(actor, "transfers", "depart", { id });
}

/** `part` of each line arrives in good order. The rest stays on the way, or is damaged when `damaged` is set. */
export async function takeStock(actor: OrgActor, id: string, part = 1, damaged = false) {
  const items = (await linesOf(id)).map((l) => {
    const open = Number(l.dispatched), received = part === 1 ? open : Math.max(0, Math.floor(open * part));
    return { itemId: l.id, received, damaged: damaged ? round(open - received) : 0, missing: 0 };
  });
  await act(actor, "transfers", "receive", { id, items });
}

async function tradeBetween(actor: OrgActor, store: string, mainId: string, [lahore, islamabad, gujranwala, sialkot]: string[]) {
  const done = await askForStock(actor, store, lahore, await spare(store, 4), "Weekly stock");
  await sendStock(actor, done);
  await takeStock(actor, done);
  await act(actor, "transfers", "complete", { id: done });
  const partly = await askForStock(actor, store, islamabad, await spare(store, 3, 4), "Weekend orders");
  await sendStock(actor, partly);
  await takeStock(actor, partly, 0.5);
  const broken = await askForStock(actor, store, gujranwala, await spare(store, 2, 7), "Running low");
  await sendStock(actor, broken);
  await takeStock(actor, broken, 0.8, true);
  await askForStock(actor, store, sialkot, await spare(store, 3, 9), "Needed for a wedding party");

  const wants = async (branchId: string, skip: number) => (await prisma.ingredient.findMany({ where: { restaurantId: branchId }, orderBy: { name: "asc" }, skip, take: 2, select: { id: true } })).map((i) => ({ ingredientId: i.id, quantity: 5 }));
  const requests: string[] = [];
  for (const [i, branchId] of [lahore, islamabad, sialkot].entries()) requests.push((await act<{ id: string }>(actor, "purchases", "request", { branchId, note: "Demo request", items: await wants(branchId, i === 2 ? 6 : 2) })).id);
  for (const id of requests.slice(0, 2)) await act(actor, "purchases", "decide", { id, approve: true });
  const supplier = await prisma.supplier.findFirst({ where: { restaurantId: store, isActive: true }, orderBy: { name: "asc" } });
  if (supplier) await act(actor, "purchases", "order", { requestIds: requests.slice(0, 2), buyerId: store, supplierId: supplier.id, notes: "Demo order" });

  const money = async (fromId: string, toId: string, amount: number, purpose: string) => (await act<{ id: string }>(actor, "funds", "request", { fromId, toId, amount, fromAccount: "1010", toAccount: "1010", purpose })).id;
  const sent = await money(lahore, mainId, 25_000, "Share of the kitchen equipment");
  await act(actor, "funds", "approve", { id: sent, reference: "DEMO-TRF-1" });
  await act(actor, "funds", "receive", { id: sent, amount: 25_000 });
  await money(mainId, sialkot, 10_000, "Opening float");
}

export interface SimulatedHub { minutesAgo: number; pending: number; devices: number }
/**
 * A Hub that exists only on paper. Its clock stands still at `simulatedAt`, so the state shown does not drift,
 * and nobody knows a secret that would let a real computer speak for it.
 */
export async function simulateHub(branchId: string, { minutesAgo, pending, devices }: SimulatedHub) {
  const now = new Date(), seen = new Date(now.getTime() - minutesAgo * 60_000);
  const health = { simulatedAt: now.toISOString(), pending, review: 0, devicesOnline: devices, kitchensOnline: Math.min(1, devices), databaseOk: true, resting: false };
  await prisma.$transaction(async (tx) => {
    await tx.localHub.deleteMany({ where: { restaurantId: branchId } });
    const hub = await tx.localHub.create({ data: { restaurantId: branchId, activeFor: branchId, name: "Demo Hub (simulated)", tokenHash: `demo:${randomBytes(32).toString("hex")}`, certificate: "simulated", fingerprint: "simulated", version: "demo", addresses: [], port: 7443, health, lastSeenAt: seen, pairedByName: "Demo" } });
    await tx.localHubDevice.createMany({ data: Array.from({ length: 4 }, (_, i) => ({ hubId: hub.id, id: `${hub.id}-${i}`, restaurantId: branchId, name: ["Till", "Kitchen screen", "Waiter tablet", "Manager laptop"][i], type: i === 1 ? "KITCHEN" : "POS", role: i === 1 ? "KITCHEN" : "CASHIER", status: "TRUSTED", online: i < devices, registeredAt: seen, lastSeenAt: seen })) });
  });
}

/** What each new branch gets before head office works with it. Passed in, because generating one place lives in another service. */
type GenerateBranch = (branchId: string, orders: number, seed: string) => Promise<unknown>;

/** Five branches and a warehouse that trade with each other through the real services. */
export async function buildNetwork(mainId: string, generate: GenerateBranch, progress: (label: string, done: number, total: number) => void) {
  const steps = DEMO_BRANCHES.length + 4;
  let done = 0;
  const step = (label: string) => progress(label, done++, steps);
  if (!(await prisma.order.count({ where: { restaurantId: mainId } }))) throw new AppError("Generate the demo data first. It becomes the main branch.", 409);
  step("Removing the old demo branches");
  await prisma.$transaction((tx) => clearNetwork(tx, mainId), TX);
  const organizationId = await prepareOrganization(mainId);
  const ids: string[] = [];
  for (const [i, place] of DEMO_BRANCHES.entries()) {
    step(`Building ${place.name}`);
    const id = await openPlace(mainId, organizationId, place, "BRANCH");
    ids.push(id);
    await generate(id, place.orders, `tableos-${place.code}`);
    await prisma.$transaction((tx) => settle(tx, id, place, i + 1), TX);
  }
  step("Filling the warehouse");
  const store = await openPlace(mainId, organizationId, STORE, "WAREHOUSE");
  const actor = await demoOwner(mainId);
  await joinCatalogue(actor, mainId, ids, store);
  await fillStore(store);
  step("Moving goods and money between branches");
  await tradeBetween(actor, store, mainId, ids);
  await shareGuests(organizationId, mainId, ids);
  await act(actor, "staff", "assign", { userId: accountId(ids[0], "MANAGER"), role: "REGIONAL_MANAGER", scope: "REGION", region: "Punjab Central" });
  step("Checking the branches");
  await simulateHub(ids[0], { minutesAgo: 0, pending: 0, devices: 4 });
  await simulateHub(ids[1], { minutesAgo: 0, pending: 14, devices: 3 });
  await simulateHub(ids[3], { minutesAgo: 190, pending: 6, devices: 2 });
  await act(actor, "health", "check", {});
  progress("Done", steps, steps);
  return { branches: ids.length + 1, warehouses: 1 };
}
