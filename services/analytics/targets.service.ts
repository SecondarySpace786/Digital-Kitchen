import "server-only";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { judgeTarget, TARGET_KEYS, TARGET_METRICS, type TargetMetricKey } from "@/lib/analytics/targets";
import { NotFoundError } from "@/lib/errors";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { act, assertCan, id, profileOf, READERS, type Actor, type Resource } from "./context";
import { measuresOf } from "./measures.service";
import { analyticsReady, requireAnalytics } from "./ready";

export async function targetRows(actor: Actor, now = new Date(), onlyCurrent = false) {
  if (!(await analyticsReady())) return [];
  const { timezone } = await profileOf(actor.restaurantId);
  const today = localDay(now, timezone);
  const list = (await prisma.businessTarget.findMany({ where: { restaurantId: actor.restaurantId, ...(onlyCurrent ? { startDay: { lte: today }, endDay: { gte: today } } : {}) }, orderBy: [{ endDay: "desc" }, { createdAt: "desc" }], take: 100 }))
    .filter((t) => t.metric in TARGET_METRICS && can(actor, TARGET_METRICS[t.metric as TargetMetricKey].permission));
  // Goals for the same days share one reading of the records.
  const readers = new Map([...new Set(list.map((t) => `${t.startDay}:${t.endDay}`))].map((key) => { const [from, to] = key.split(":"); return [key, measuresOf(actor.restaurantId, { start: startOfDay(from, timezone), end: startOfDay(addDays(to, 1), timezone) }, timezone)] as const; }));
  return Promise.all(list.map(async (t) => {
    const metric = t.metric as TargetMetricKey;
    const actual = t.startDay > today ? null : await readers.get(`${t.startDay}:${t.endDay}`)!.read[metric]();
    return { id: t.id, name: t.name, metric, label: TARGET_METRICS[metric].label, unit: TARGET_METRICS[metric].unit, lowerIsBetter: "lowerIsBetter" in TARGET_METRICS[metric], value: Number(t.value), startDay: t.startDay, endDay: t.endDay, by: t.createdByName, actual, ...judgeTarget({ metric, value: Number(t.value), startDay: t.startDay, endDay: t.endDay }, actual, today) };
  }));
}
export type TargetRow = Awaited<ReturnType<typeof targetRows>>[number];

const input = z.object({ id: id.optional(), name: z.string().trim().min(1, "Give the target a name.").max(80), metric: z.enum(TARGET_KEYS as [TargetMetricKey, ...TargetMetricKey[]]), value: z.coerce.number().positive("Enter a value above zero.").max(100_000_000_000), startDay: z.iso.date(), endDay: z.iso.date() })
  .refine((t) => t.startDay <= t.endDay, { path: ["endDay"], message: "The last day must be after the first day." })
  .refine((t) => Date.parse(t.endDay) - Date.parse(t.startDay) <= 1100 * 86_400_000, { path: ["endDay"], message: "Choose at most three years." });

export const targetsResource: Resource = {
  any: READERS,
  read: async (actor) => ({ ready: await analyticsReady(), targets: await targetRows(actor), metrics: TARGET_KEYS.filter((k) => can(actor, TARGET_METRICS[k].permission)) }),
  actions: {
    save: act(null, input, async (actor, { id: own, ...data }) => {
      await requireAnalytics();
      assertCan(actor, TARGET_METRICS[data.metric].permission);
      const { restaurantId } = actor;
      if (own) {
        const { count } = await prisma.businessTarget.updateMany({ where: { id: own, restaurantId }, data });
        if (!count) throw new NotFoundError("This target no longer exists.");
      } else await prisma.businessTarget.create({ data: { ...data, restaurantId, createdByName: actor.name ?? "" } });
      await recordStaffActivitySafe(prisma, { restaurantId, userId: actor.userId, action: `${own ? "Changed" : "Added"} the target "${data.name}"`, entityType: "BusinessTarget", entityId: own ?? data.name });
    }),
    remove: act(null, z.object({ id }), async (actor, { id: own }) => {
      await requireAnalytics();
      const { count } = await prisma.businessTarget.deleteMany({ where: { id: own, restaurantId: actor.restaurantId } });
      if (!count) throw new NotFoundError("This target no longer exists.");
    }),
  },
};
