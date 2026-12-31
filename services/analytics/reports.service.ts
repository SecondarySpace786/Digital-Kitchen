import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import { buildReport, choicesOf, DATA_SET_KEYS, DATA_SETS, definitionSchema, DIMENSIONS, matches, type DataSet, type Definition } from "@/lib/analytics/builder";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { isOwner } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { act, heading, id, READERS, scopeOf, type Actor, type Resource } from "./context";
import { analyticsReady, requireAnalytics } from "./ready";
import { loadFacts } from "./report-facts.service";

/** Checked every time a report is made, so a role that lost a permission loses the report as well. */
export function mayRead(actor: Actor, definition: Pick<Definition, "dataset" | "metrics">) {
  const set: DataSet = DATA_SETS[definition.dataset];
  return can(actor, ...set.any) && definition.metrics.every((m) => { const own = set.metrics[m]?.permission; return !own || can(actor, own); });
}

export async function runDefinition(actor: Actor, raw: unknown, now = new Date()) {
  const definition = definitionSchema.parse(raw);
  if (!mayRead(actor, definition)) throw new ForbiddenError("Your role may not see the data of this report.");
  const { key, from, to } = definition.period;
  const scope = await scopeOf(actor, { period: key, ...(from ? { from } : {}), ...(to ? { to } : {}) }, "this_month", now);
  const rows = await loadFacts(definition.dataset, scope);
  const filters = Object.entries(definition.filters).filter(([, v]) => v.length).map(([k, v]) => `${DIMENSIONS[k]}: ${v.join(", ")}`);
  return { ...heading(scope), definition, about: filters, sheet: buildReport(definition, rows), choices: choicesOf(definition.dataset, rows), records: rows.filter((r) => matches(r, definition.filters)).length };
}
export type ReportView = Awaited<ReturnType<typeof runDefinition>>;

const mine = (actor: Actor): Prisma.SavedReportWhereInput => ({ restaurantId: actor.restaurantId, ...(isOwner(actor.role) ? {} : { OR: [{ createdById: actor.userId }, { shared: true }] }) });

/** Reports this person made or that were shared, without those about data the person may not see. */
export async function savedReports(actor: Actor) {
  if (!(await analyticsReady())) return [];
  const rows = await prisma.savedReport.findMany({ where: mine(actor), orderBy: { updatedAt: "desc" }, take: 200 });
  return rows.flatMap((r) => {
    const parsed = definitionSchema.safeParse(r.definition);
    if (!parsed.success || !mayRead(actor, parsed.data)) return [];
    return [{ id: r.id, name: r.name, shared: r.shared, by: r.createdByName, own: r.createdById === actor.userId || isOwner(actor.role), updatedAt: r.updatedAt, definition: parsed.data, data: DATA_SETS[parsed.data.dataset].label }];
  });
}
export type SavedReportView = Awaited<ReturnType<typeof savedReports>>[number];

export async function savedReport(actor: Actor, reportId: string) {
  const own = (await savedReports(actor)).find((r) => r.id === reportId);
  if (!own) throw new NotFoundError("This report no longer exists, or your role may not open it.");
  return own;
}

const editable = async (actor: Actor, reportId: string) => {
  await requireAnalytics();
  const report = await savedReport(actor, reportId);
  if (!report.own) throw new ForbiddenError("Only the person who made this report can change it. Duplicate it to make your own.");
  return report;
};
const name = z.string().trim().min(1, "Give the report a name.").max(80);
const MOST = 200;

async function create(actor: Actor, data: { name: string; definition: Definition; shared: boolean }) {
  if (await prisma.savedReport.count({ where: { restaurantId: actor.restaurantId } }) >= MOST) throw new AppError(`You can keep up to ${MOST} reports. Delete one first.`, 409, "TOO_MANY");
  return prisma.savedReport.create({ data: { ...data, restaurantId: actor.restaurantId, createdById: actor.userId, createdByName: actor.name ?? "" }, select: { id: true } });
}

export const reportsResource: Resource = {
  any: [...READERS, "campaigns.manage", "staff.manage", "inventory.costs", "complaints.view", "finance.view"],
  read: async (actor) => ({ ready: await analyticsReady(), reports: await savedReports(actor), sets: DATA_SET_KEYS.filter((k) => can(actor, ...DATA_SETS[k].any)) }),
  actions: {
    run: act(null, z.object({ definition: definitionSchema }), (actor, { definition }) => runDefinition(actor, definition)),
    save: act(null, z.object({ id: id.optional(), name, shared: z.boolean().default(false), definition: definitionSchema }), async (actor, { id: own, ...data }) => {
      await requireAnalytics();
      if (!mayRead(actor, data.definition)) throw new ForbiddenError("Your role may not see the data of this report.");
      if (!own) return create(actor, data);
      await editable(actor, own);
      await prisma.savedReport.update({ where: { id: own }, data });
      return { id: own };
    }),
    duplicate: act(null, z.object({ id }), async (actor, input) => { await requireAnalytics(); const r = await savedReport(actor, input.id); return create(actor, { name: `${r.name} (copy)`.slice(0, 80), definition: r.definition, shared: false }); }),
    remove: act(null, z.object({ id }), async (actor, input) => {
      await editable(actor, input.id);
      const used = await prisma.reportSchedule.findFirst({ where: { restaurantId: actor.restaurantId, sections: { has: `report:${input.id}` } }, select: { name: true } });
      if (used) throw new AppError(`The scheduled report "${used.name}" uses this report. Change it first.`, 409, "IN_USE");
      await prisma.savedReport.delete({ where: { id: input.id } });
    }),
  },
};
