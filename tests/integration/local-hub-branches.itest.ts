import { Cloud, endWorlds, HubProcess, makeSale, TestDevice, until, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "@/lib/prisma";
import type { PosData } from "@/services/pos/catalog.service";
import { createOrganization } from "@/services/organization/setup.service";
import { read, signIn } from "./organization-world";

/** Two branches of one organization, each with its own real Hub and its own internet connection. */
interface Site { world: World; cloud: Cloud; hub: HubProcess; till: TestDevice; menu: PosData }
const TOTAL = 500;
let gujrat: Site, lahore: Site, organizationId: string;

async function open(tag: string): Promise<Site> {
  const [cloud, hub] = [new Cloud(), new HubProcess()];
  await cloud.start();
  const at = await world(tag);
  await prisma.restaurant.update({ where: { id: at.id }, data: { taxRate: 0, serviceChargeRate: 0 } });
  await hub.start();
  await hub.pair(cloud, at.owner);
  await until(async () => (await hub.ask<{ stations: unknown[] }>("state")).stations.length, "the menu");
  const till = await new TestDevice(hub, cloud.url, at.owner.userId).join("Till", "MANAGER");
  await till.ready();
  return { world: at, cloud, hub, till, menu: (await till.link.request("setup", {})).setup!.till };
}
const sale = (site: Site) => makeSale(site.world, site.menu, site.till.key.deviceId, [{ dish: "burger", quantity: 1 }], { pay: TOTAL });
const sell = (site: Site, sold = sale(site)) => site.till.link.request("sell", { sale: sold, sentAt: new Date().toISOString() });
const online = (site: Site) => prisma.order.count({ where: { restaurantId: site.world.id } });
const settled = (site: Site) => until(async () => { const s = await site.hub.sync(); return s.state === "ONLINE" && !s.pending ? s : null; }, "everything to reach the cloud", 30_000);

before(async () => {
  [gujrat, lahore] = await Promise.all([open("branch-gujrat"), open("branch-lahore")]);
  const main = await prisma.restaurant.findUniqueOrThrow({ where: { id: gujrat.world.id } });
  await prisma.organization.deleteMany({ where: { branches: { some: { restaurantId: { in: [gujrat.world.id, lahore.world.id] } } } } });
  await prisma.$transaction((tx) => createOrganization(tx, main, gujrat.world.owner.userId));
  organizationId = `org_${main.id}`;
  await prisma.branch.create({ data: { restaurantId: lahore.world.id, organizationId, code: "LHR-01", status: "ACTIVE" } });
});
after(async () => {
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  for (const site of [gujrat, lahore]) { site?.till.close(); await site?.hub.remove(); site?.cloud.stop(); }
  await endWorlds([gujrat, lahore].filter(Boolean).map((s) => s.world));
});

test("one branch without internet sells on, stops nobody else, and arrives once", async () => {
  lahore.cloud.online = false;
  const offline = [sale(lahore), sale(lahore), sale(lahore)];
  for (const sold of offline) await sell(lahore, sold);
  for (let i = 0; i < 2; i += 1) await sell(gujrat);
  await settled(gujrat);
  assert.deepEqual([await online(gujrat), await online(lahore)], [2, 0]);

  const owner = await signIn(gujrat.world.owner.userId);
  const revenue = async () => {
    const { sheet } = await read<{ sheet: { cards: { key: string; value: number }[]; tables: { id: string; rows: { id: string; open: number }[] }[] } }>(owner, "sheet", "page=overview&tab=summary&period=today");
    return sheet.cards.find((c) => c.key === "pending")!.value;
  };
  assert.equal(await revenue(), 2, "head office shows only what the cloud knows");

  await prisma.localHub.updateMany({ where: { activeFor: lahore.world.id }, data: { lastSeenAt: new Date(Date.now() - 2 * 3_600_000) } });
  const health = await read<{ rows: { id: string; state: string; stale: boolean }[] }>(owner, "health");
  const stateOf = (id: string) => health.rows.find((r) => r.id === id)!;
  assert.notEqual(stateOf(lahore.world.id).state, "ONLINE", "a silent branch is not shown as online");

  lahore.cloud.online = true;
  await Promise.all([settled(lahore), settled(gujrat)]);
  // The till hands in its own copy of a sale as well.
  await sell(lahore, offline[0]);
  await settled(lahore);
  assert.deepEqual([await online(gujrat), await online(lahore)], [2, 3]);
  assert.equal(await revenue(), 5);
  const numbers = await prisma.order.findMany({ where: { restaurantId: lahore.world.id }, select: { orderNumber: true } });
  assert.equal(new Set(numbers.map((n) => n.orderNumber)).size, 3);
  for (const { orderNumber } of numbers) assert.match(orderNumber, /^ORD-[1-9][0-9]{5}$/);
});

test("a sale of one branch is refused by the Hub of another", async () => {
  await assert.rejects(sell(gujrat, { ...sale(gujrat), restaurantId: lahore.world.id }));
  assert.equal(await online(lahore), 3);
});
