import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { SCENARIO_KINDS, SCENARIOS } from "@/lib/analytics/scenarios";
import { AppError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { act, id, type Actor, type Resource } from "./context";
import { analyticsReady, requireAnalytics } from "./ready";

const COSTS = ["finance.view", "finance.reports", "inventory.costs"] as const;
const MOST = 100;

const owned = async (actor: Actor, own: string) => {
  const row = await prisma.savedScenario.findFirst({ where: { id: own, restaurantId: actor.restaurantId } });
  if (!row) throw new NotFoundError("This scenario no longer exists.");
  return row;
};

export const scenariosResource: Resource = {
  any: [...COSTS],
  read: async (actor, query) => {
    if (!(await analyticsReady())) return { ready: false, scenarios: [] };
    const kind = query.get("kind");
    return { ready: true, scenarios: await prisma.savedScenario.findMany({ where: { restaurantId: actor.restaurantId, ...(SCENARIO_KINDS.includes(kind as never) ? { kind: kind! } : {}) }, orderBy: { updatedAt: "desc" }, take: MOST, select: { id: true, kind: true, name: true, input: true, createdByName: true, updatedAt: true } }) };
  },
  actions: {
    save: act(null, z.object({ id: id.optional(), kind: z.enum(SCENARIO_KINDS), name: z.string().trim().min(1, "Give the scenario a name.").max(80), input: z.unknown() }), async (actor, { id: own, ...raw }) => {
      await requireAnalytics();
      const data = { ...raw, input: SCENARIOS[raw.kind].parse(raw.input) };
      if (own) { await owned(actor, own); await prisma.savedScenario.update({ where: { id: own }, data }); return { id: own }; }
      if (await prisma.savedScenario.count({ where: { restaurantId: actor.restaurantId } }) >= MOST) throw new AppError(`You can keep up to ${MOST} scenarios. Delete one first.`, 409, "TOO_MANY");
      return prisma.savedScenario.create({ data: { ...data, restaurantId: actor.restaurantId, createdById: actor.userId, createdByName: actor.name ?? "" }, select: { id: true } });
    }),
    duplicate: act(null, z.object({ id }), async (actor, { id: own }) => {
      await requireAnalytics();
      const { kind, name, input: values } = await owned(actor, own);
      return prisma.savedScenario.create({ data: { kind, name: `${name} (copy)`.slice(0, 80), input: values as Prisma.InputJsonValue, restaurantId: actor.restaurantId, createdById: actor.userId, createdByName: actor.name ?? "" }, select: { id: true } });
    }),
    remove: act(null, z.object({ id }), async (actor, { id: own }) => { await requireAnalytics(); await owned(actor, own); await prisma.savedScenario.delete({ where: { id: own } }); }),
  },
};
