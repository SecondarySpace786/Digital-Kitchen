import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { COUNT_LIMITS, countsFor, PRESET_KEYS, RANGE_DAYS, type DemoCounts } from "@/lib/demo/config";
import { WORLD_KEYS, type World } from "@/lib/demo/context";
import { SeededRandom } from "@/lib/demo/prng";
import { buildWorld } from "@/lib/demo/registry";
import { prisma } from "@/lib/prisma";
import { analyticsReady } from "@/services/analytics/ready";
import { cxReady } from "@/services/cx/ready";
import { deliveryReady } from "@/services/delivery/ready";
import { syncLedger } from "@/services/finance/ledger.service";
import { loyaltyReady } from "@/services/loyalty/ready";
import { withLease } from "./lease";
import { buildNetwork } from "./network.service";
import { accountId, DEMO_ROLES, organizationOf, wipeWorkspace } from "./workspace.service";

const countShape = Object.fromEntries(
  Object.entries(COUNT_LIMITS).map(([key, [min, max]]) => [key, z.number().int().min(min).max(max).optional()])
) as Record<keyof DemoCounts, z.ZodOptional<z.ZodNumber>>;

export const generateSchema = z.object({
  preset: z.enum(PRESET_KEYS).default("medium"),
  counts: z.object(countShape).partial().optional(),
  range: z.enum(Object.keys(RANGE_DAYS) as [keyof typeof RANGE_DAYS]).default("90d"),
  days: z.number().int().min(1).max(730).optional(),
  seed: z.string().trim().min(1).max(60).default("tableos-demo"),
  modules: z.array(z.string()).max(30).optional(),
});

export type Progress = (label: string, done: number, total: number) => void;

const CHUNK = 1000;
const HISTORY_LIMIT = 20;

async function insert(tx: Prisma.TransactionClient, world: World, keys: (keyof World)[], progress: Progress) {
  const total = keys.reduce((sum, key) => sum + world[key].length, 0);
  let done = 0;
  for (const key of keys) {
    const delegate = (tx as unknown as Record<string, { createMany(args: { data: object[] }): Promise<unknown> }>)[key];
    for (let i = 0; i < world[key].length; i += CHUNK) {
      const data = world[key].slice(i, i + CHUNK) as object[];
      await delegate.createMany({ data });
      done += data.length;
      progress(`Saving ${key}`, done, total);
    }
  }
}

/** Inventory counts history as already handled, and open tables point at their visit. */
async function finish(tx: Prisma.TransactionClient, restaurantId: string, world: World, since: Date) {
  const inventory = { enabled: world.ingredient.length > 0, enabledAt: since, autoAvailability: false, expiryWarningDays: 7 };
  await tx.inventorySettings.upsert({ where: { restaurantId }, create: { restaurantId, ...inventory }, update: inventory });
  for (const session of world.diningSession.filter((s) => s.status === "OPEN")) {
    await tx.table.update({ where: { id: session.tableId }, data: { activeSessionId: session.id } });
  }
}

/**
 * Replaces the workspace's data in one transaction: it either all lands or
 * nothing changes, so a failed run is safe to repeat.
 */
export async function generateDemo(restaurantId: string, options: z.infer<typeof generateSchema>, progress: Progress = () => {}) {
  return withLease(restaurantId, async () => {
    const started = Date.now();
    const now = new Date();
    const days = options.days ?? RANGE_DAYS[options.range];
    const counts = { ...countsFor(options.preset, days), ...options.counts };
    progress("Building records", 0, 1);
    const [care, points, trips, analytics] = await Promise.all([cxReady(), loyaltyReady(), deliveryReady(), analyticsReady()]);
    const { world, modules } = buildWorld(
      {
        restaurantId,
        counts,
        days,
        now,
        rng: new SeededRandom(options.seed),
        accounts: DEMO_ROLES.map((role) => ({ id: accountId(restaurantId, role), role, name: `Demo ${role[0]}${role.slice(1).toLowerCase()}` })),
        taxRate: 5,
        serviceRate: 2.5,
      },
      options.modules,
      [...(care ? [] : ["care"]), ...(points ? [] : ["loyalty", "campaigns"]), ...(trips ? [] : ["dispatch"]), ...(analytics ? [] : ["analytics"])]
    );
    const owned = new Set(modules.flatMap((m) => m.owns));
    const keys = WORLD_KEYS.filter((key) => owned.has(key));
    const total = keys.reduce((sum, key) => sum + world[key].length, 0);

    await prisma.$transaction(
      async (tx) => {
        progress("Clearing previous demo data", 0, 1);
        await wipeWorkspace(tx, restaurantId);
        await insert(tx, world, keys, progress);
        await finish(tx, restaurantId, world, new Date(now.getTime() - (days + 2) * 86_400_000));
      },
      { timeout: 290_000, maxWait: 15_000 }
    );
    if (owned.has("journalEntry")) {
      progress("Posting the books", 0, 1);
      await syncLedger(restaurantId);
    }

    const entry = {
      at: now.toISOString(),
      preset: options.preset,
      seed: options.seed,
      days,
      modules: modules.map((m) => m.id),
      records: total,
      counts: Object.fromEntries(keys.map((key) => [key, world[key].length])),
      ms: Date.now() - started,
    };
    const { history } = await prisma.demoWorkspace.findUniqueOrThrow({ where: { restaurantId }, select: { history: true } });
    await prisma.demoWorkspace.update({
      where: { restaurantId },
      data: {
        seed: options.seed,
        history: [entry, ...(history as object[])].slice(0, HISTORY_LIMIT) as Prisma.InputJsonValue,
        simStatus: "STOPPED",
        simEvents: 0,
        simLog: [],
      },
    });
    return entry;
  });
}

/** Adds the demo branches. The demo restaurant that exists already becomes the main branch and keeps its records. */
export async function generateNetwork(restaurantId: string, progress: Progress = () => {}) {
  return withLease(restaurantId, async () => {
    const started = Date.now();
    const { history } = await prisma.demoWorkspace.findUniqueOrThrow({ where: { restaurantId } });
    const days = Math.min(90, (history as { days?: number }[])[0]?.days ?? 30);
    const branch = (id: string, orders: number, seed: string) => generateDemo(id, generateSchema.parse({ preset: "small", days, seed, counts: { orders } }));
    return { ...(await buildNetwork(restaurantId, branch, progress)), ms: Date.now() - started };
  });
}

export async function resetDemo(restaurantId: string) {
  return withLease(restaurantId, async () => {
    await prisma.$transaction((tx) => wipeWorkspace(tx, restaurantId), { timeout: 120_000, maxWait: 15_000 });
    await prisma.demoWorkspace.update({ where: { restaurantId }, data: { simStatus: "STOPPED", simEvents: 0, simLog: [] } });
  });
}

export async function deleteDemo(restaurantId: string) {
  return withLease(restaurantId, async () => {
    await prisma.$transaction(
      async (tx) => {
        const organizationId = await organizationOf(restaurantId, tx);
        await wipeWorkspace(tx, restaurantId);
        if (organizationId) await tx.organization.delete({ where: { id: organizationId } });
        await tx.user.deleteMany({ where: { restaurantId } });
        await tx.restaurant.delete({ where: { id: restaurantId } });
      },
      { timeout: 120_000, maxWait: 15_000 }
    );
  });
}
