import "server-only";
import { fileName, fileOf, type Cover, type Format, type Report } from "@/lib/analytics/files";
import { prisma } from "@/lib/prisma";
import { scenarioSheet, type ScenarioKind } from "@/lib/analytics/scenarios";
import { can } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { heading, READERS, scopeOf, type Actor, type Resource } from "./context";
import { analyticsReady } from "./ready";
import { runDefinition, savedReport, type ReportView } from "./reports.service";
import { openTab, type OpenTab } from "./sheets.service";

type Opened = Pick<OpenTab | ReportView, "restaurant" | "currency" | "timezone" | "period" | "demo" | "updatedAt">;

export const coverOf = (view: Opened, by?: string): Cover => ({
  restaurant: view.restaurant, currency: view.currency, timezone: view.timezone, from: view.period.from, to: view.period.to, demo: view.demo, by,
  generated: view.updatedAt.toLocaleString("en-GB", { timeZone: view.timezone, dateStyle: "medium", timeStyle: "short" }),
});

/** The choices on a tab that change its figures, in words, so a printed report says what it shows. */
export function choicesInWords(query: URLSearchParams) {
  const names: Record<string, string> = { grain: "Grouped by", metric: "Figure", horizon: "Looking ahead", byCategory: "Compared within categories", channel: "Order type" };
  return Object.entries(names).flatMap(([key, label]) => (query.get(key) ? [`${label}: ${query.get(key) === "1" ? "yes" : query.get(key) === "0" ? "no" : query.get(key)!.replaceAll("_", " ")}`] : []));
}

export const download = (name: string, file: ReturnType<typeof fileOf>) => new Response(file.body as BodyInit, { headers: { "Content-Type": file.type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });

async function remember(actor: Actor, title: string, format: Format, view: Opened, rows: number) {
  if (!(await analyticsReady())) return;
  await prisma.reportExport.create({ data: { restaurantId: actor.restaurantId, report: title, format, periodFrom: view.period.from, periodTo: view.period.to, rows, userId: actor.userId, userName: actor.name ?? "" } });
}

async function send(actor: Actor, format: Format, view: Opened, report: Report) {
  const cover = coverOf(view, actor.name);
  const file = fileOf(format, cover, [report]);
  await remember(actor, report.title, format, view, file.rows);
  return download(fileName(report.title, cover, format), file);
}

export async function exportTab(actor: Actor, page: string, tab: string, query: URLSearchParams, format: Format) {
  const view = await openTab(actor, page, tab, query);
  return send(actor, format, view, { title: view.title, about: choicesInWords(query), sheet: view.sheet });
}

export async function exportReport(actor: Actor, input: { id?: string; name?: string; definition?: unknown }, format: Format) {
  const saved = input.id ? await savedReport(actor, input.id) : null;
  const view = await runDefinition(actor, saved?.definition ?? input.definition);
  return send(actor, format, view, { title: saved?.name ?? (input.name?.trim().slice(0, 80) || "Custom report"), about: view.about, sheet: view.sheet });
}

/** A calculation on the simulator pages as a file. It is worked out again here, so the file never holds figures made up by a browser. */
export async function exportScenario(actor: Actor, input: { kind: ScenarioKind; name: string; input: unknown }, format: Format) {
  if (!can(actor, "finance.view", "finance.reports", "inventory.costs")) throw new ForbiddenError();
  const scope = await scopeOf(actor, {});
  return send(actor, format, heading(scope), { title: input.name, about: ["A what-if calculation, not a record of the restaurant"], sheet: scenarioSheet(input.kind, input.input) });
}

/** Owners and managers see every download; everyone else sees their own. The files themselves are not kept. */
export const exportsResource: Resource = {
  any: READERS,
  read: async (actor) => ({
    ready: await analyticsReady(),
    exports: (await analyticsReady()) ? await prisma.reportExport.findMany({ where: { restaurantId: actor.restaurantId, ...(["OWNER", "SUPER_ADMIN", "MANAGER"].includes(actor.role) ? {} : { userId: actor.userId }) }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, report: true, format: true, periodFrom: true, periodTo: true, rows: true, userName: true, createdAt: true } }) : [],
  }),
};
