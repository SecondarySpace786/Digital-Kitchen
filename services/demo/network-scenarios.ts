import "server-only";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { consumeStock, lockIngredients, stockOf } from "@/services/inventory/stock.service";
import { RESOURCES } from "@/services/organization";
import { demoEnv, type DemoEnv } from "./events";
import { askForStock, demoOwner, sendStock, simulateHub, spare, takeStock } from "./network.service";
import { plainOrders, sellAgain } from "./sales-copies";
import type { Scenario } from "./scenarios";
import { organizationOf } from "./workspace.service";

const OFFICE = "/dashboard/organization";
const DAY = 86_400_000;

async function place(env: DemoEnv, code: string) {
  const organizationId = await organizationOf(env.restaurantId);
  const branch = organizationId && (await prisma.branch.findFirst({ where: { organizationId, code } }));
  if (!branch) throw new AppError("Create the demo branches first.", 409);
  return branch.restaurantId;
}

const checkHealth = async (env: DemoEnv) => RESOURCES.health.actions!.check.run(await demoOwner(env.restaurantId), {});

async function emptyShelves(env: DemoEnv) {
  const id = await place(env, "LHR-01");
  const rows = await prisma.ingredient.findMany({ where: { restaurantId: id, isActive: true }, orderBy: { name: "asc" }, take: 4, select: { id: true } });
  await prisma.$transaction(async (tx) => {
    const locked = await lockIngredients(tx, id, rows.map((r) => r.id));
    for (const ingredient of locked.values()) {
      const { usable } = await stockOf(tx, ingredient.id);
      const free = usable - Number(ingredient.reserved);
      if (free > 0) await consumeStock(tx, ingredient, { type: "WASTAGE", quantity: free, reason: "Demo: shelves emptied", userName: "Demo Owner", strict: false });
    }
  }, { timeout: 60_000, maxWait: 15_000 });
  await checkHealth(env);
}

async function complaints(env: DemoEnv) {
  const branch = await demoEnv(await place(env, "ISB-01"));
  const guests = await prisma.customer.findMany({ where: { restaurantId: branch.restaurantId, orders: { some: {} } }, take: 6, orderBy: { id: "asc" }, select: { name: true, phone: true, orders: { take: 1, orderBy: { createdAt: "desc" }, select: { id: true } } } });
  for (const [i, guest] of guests.entries()) {
    await createComplaint(branch.viewer, createComplaintSchema.parse({ guestName: guest.name ?? "Demo guest", guestPhone: guest.phone ?? "", orderId: guest.orders[0].id, source: "PHONE", category: i % 2 ? "Late delivery" : "Cold food", priority: i < 2 ? "HIGH" : "MEDIUM", title: i % 2 ? "Food arrived late" : "Food was cold", description: "Demo complaint for comparing branches." }));
  }
  await checkHealth(env);
}

async function busyBranch(env: DemoEnv) {
  const branch = await demoEnv(await place(env, "GRW-01"));
  const now = Date.now();
  const orders = await plainOrders(branch, new Date(now - 90 * DAY), new Date(now), 60);
  await sellAgain(branch, orders.map((source, i) => ({ source, at: new Date(now - (i + 1) * 9 * 60_000) })));
}

/** Situations that only exist with several branches. */
const SITUATIONS: Omit<Scenario, "group">[] = [
  { id: "branch-outage", label: "Branch internet outage", expect: "Sialkot is out of contact with 23 operations waiting. Simulated, no real Hub is touched.", href: `${OFFICE}/health`, run: async (env) => { await simulateHub(await place(env, "SKT-01"), { minutesAgo: 190, pending: 23, devices: 3 }); await checkHealth(env); } },
  { id: "branch-back", label: "Branch back online", expect: "Sialkot is in contact again and its alert ends.", href: `${OFFICE}/health`, run: async (env) => { await simulateHub(await place(env, "SKT-01"), { minutesAgo: 0, pending: 0, devices: 4 }); await checkHealth(env); } },
  { id: "branch-shortage", label: "Stock shortage in a branch", expect: "Four ingredients run out in Lahore. Head office gets an alert and transfer suggestions.", href: `${OFFICE}/warehouse`, run: emptyShelves },
  { id: "transfer-approval", label: "Transfer to approve", expect: "Gujranwala asks the warehouse for goods.", href: `${OFFICE}/transfers`, run: async (env) => { const store = await place(env, "WH-01"); await askForStock(await demoOwner(env.restaurantId), store, await place(env, "GRW-01"), await spare(store, 3, 12), "Demo: needs approval"); } },
  { id: "transfer-partial", label: "Partly received transfer", expect: "Half of a delivery reaches Lahore. The rest stays on the way.", href: `${OFFICE}/transfers`, run: async (env) => { const store = await place(env, "WH-01"), actor = await demoOwner(env.restaurantId); const id = await askForStock(actor, store, await place(env, "LHR-01"), await spare(store, 2, 15), "Demo: partial delivery"); await sendStock(actor, id); await takeStock(actor, id, 0.5); } },
  { id: "branch-complaints", label: "More complaints in a branch", expect: "Islamabad gets six complaints at once.", href: `${OFFICE}/comparison?tab=complaints`, run: complaints },
  { id: "branch-ranking", label: "One branch sells much more", expect: "Gujranwala repeats 60 paid orders and climbs in the ranking.", href: `${OFFICE}/comparison`, run: busyBranch },
];
export const NETWORK_SCENARIOS: Scenario[] = SITUATIONS.map((scenario) => ({ ...scenario, group: "Head office" }));
