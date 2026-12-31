import "server-only";
import { after } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { can, isOwner } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { fileName, fileOf, type Report } from "@/lib/analytics/files";
import { ANALYTICS, hrefOf, PAGE_KEYS, tabOf, tabsFor } from "@/lib/analytics/pages";
import { canRetry, coveredPeriod, FREQUENCIES, MOST_TRIES, nextRun, REPORT_CHANNELS, retryAfter, type Frequency, type ReportChannel, type Timing } from "@/lib/analytics/schedule";
import { show } from "@/lib/analytics/sheet";
import { renderReportEmail, sendEmail } from "@/lib/email";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { localDay } from "@/lib/finance/period";
import { getPublicAppUrl } from "@/lib/app-url";
import { prisma } from "@/lib/prisma";
import { resolveEffectivePermissions, ROLE_LABELS, type PermissionMap } from "@/lib/rbac";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { audiencesOf } from "@/lib/cx/attention";
import { raiseAlerts } from "@/services/cx/alert.service";
import { cxReady } from "@/services/cx/ready";
import { scanAlerts } from "./alerts.service";
import { act, id, profileOf, READERS, type Actor, type Resource } from "./context";
import { coverOf } from "./export.service";
import { analyticsReady, requireAnalytics } from "./ready";
import { runDefinition, savedReport, savedReports } from "./reports.service";
import { openTab } from "./sheets.service";

const LEASE_MS = 5 * 60_000;
type State = "SENDING" | "SENT" | "FAILED" | "SKIPPED" | "UNCLEAR";
export interface Result { userId: string; name: string; channel: ReportChannel; state: State; code: string | null; note: string | null }

const NOTES: Record<string, string> = {
  DEMO_SANDBOX: "Kept in the demo inbox", EMAIL_NOT_CONFIGURED: "Email is not set up", WHATSAPP_NOT_CONFIGURED: "WhatsApp is not set up", SENDER_NOT_VERIFIED: "The sending address is not verified", INVALID_RECIPIENT: "The address does not exist", NO_RECIPIENTS: "No usable number",
  MISSING_RECIPIENT: "No address", RATE_LIMITED: "Too many messages at once", NETWORK_ERROR: "No connection", AUTH_FAILED: "The mail account refused the sign-in", PROVIDER_ERROR: "The service refused the message",
};

/** The staff members as they are today: their role, their rights and whether the account still works. */
async function recipientsOf(restaurantId: string, ids: string[]): Promise<{ actor: Actor; phone: string | null }[]> {
  const users = await prisma.user.findMany({ where: { restaurantId, id: { in: ids }, isActive: true }, select: { id: true, name: true, email: true, phone: true, role: true, permissionOverrides: true, customRole: { select: { permissions: true } } } });
  return users.map((u) => ({
    phone: u.phone,
    actor: { userId: u.id, name: u.name, email: u.email, role: u.role, permissions: resolveEffectivePermissions(u.role, u.customRole?.permissions as PermissionMap | null, u.permissionOverrides as PermissionMap | null), restaurantId, restaurantSlug: null, restaurantName: null, authMode: "database" } as unknown as Actor,
  }));
}

/** The parts of a report this person may read, built with their own rights. */
async function reportsFor(actor: Actor, sections: string[], period: { from: string; to: string }, now: Date) {
  const query = new URLSearchParams({ period: "custom", from: period.from, to: period.to });
  const reports: Report[] = [];
  let cover: ReturnType<typeof coverOf> | null = null;
  for (const section of sections) {
    try {
      if (section.startsWith("report:")) {
        const saved = await savedReport(actor, section.slice(7));
        const view = await runDefinition(actor, { ...saved.definition, period: { key: "custom", ...period } }, now);
        cover ??= coverOf(view);
        reports.push({ title: saved.name, about: view.about, sheet: view.sheet });
      } else {
        const view = await openTab(actor, ...(section.split(".") as [string, string]), query, now);
        cover ??= coverOf(view);
        reports.push({ title: view.title, about: [], sheet: view.sheet });
      }
    } catch (error) {
      if (!(error instanceof ForbiddenError || error instanceof NotFoundError)) throw error;
    }
  }
  return cover && reports.length ? { cover, reports } : null;
}

const summaryOf = ({ cover, reports }: NonNullable<Awaited<ReturnType<typeof reportsFor>>>) =>
  reports.flatMap((r) => r.sheet.cards.slice(0, reports.length > 2 ? 2 : 4).map((c): [string, string] => [c.label, [c.text, show(c.value, c.unit, cover.currency)].filter(Boolean).join(": ") + (c.caution ? ` (${c.caution.toLowerCase()})` : "")])).slice(0, 10);

type Schedule = Prisma.ReportScheduleGetPayload<object>;

async function sendOne(schedule: Pick<Schedule, "name" | "restaurantId">, channel: ReportChannel, to: { actor: Actor; phone: string | null }, built: NonNullable<Awaited<ReturnType<typeof reportsFor>>>, key: string, section = ""): Promise<{ sent: boolean; reason?: string }> {
  const { restaurantId, name } = schedule;
  const { cover, reports } = built;
  const dates = cover.from === cover.to ? cover.from : `${cover.from} to ${cover.to}`;
  const link = `${getPublicAppUrl() ?? ""}${ANALYTICS.overview.path}`;
  if (channel === "EMAIL") {
    const file = fileOf("pdf", cover, reports, name);
    return sendEmail({ restaurantId, to: to.actor.email, fromName: cover.restaurant, logTag: "REPORT_EMAIL", attachments: [{ name: fileName(name, cover, "pdf"), type: file.type, content: file.body as Uint8Array }], ...renderReportEmail({ restaurantName: cover.restaurant, name, dates, sections: reports.map((r) => r.title), figures: summaryOf(built), link }) });
  }
  if (channel === "WHATSAPP") return to.phone ? sendWhatsAppAlert(restaurantId, [`${cover.restaurant}: ${name}`, dates, ...summaryOf(built).map(([k, v]) => `${k}: ${v}`), link].join("\n"), to.phone) : { sent: false, reason: "NO_RECIPIENTS" };
  if (!(await cxReady())) return { sent: false, reason: "PROVIDER_ERROR" };
  const [page, tab] = tabOf(...(section.split(".") as [string, string])) ? section.split(".") : ["reports", "scheduled"];
  await raiseAlerts(restaurantId, [{ key: `report:${key}:${to.actor.userId}`, audience: audiencesOf(to.actor), userId: to.actor.userId, severity: "success", title: `${name} is ready`, message: `Report for ${dates}.`, href: hrefOf(page as "overview", tab, { period: "custom", from: cover.from, to: cover.to }) }]);
  return { sent: true };
}

/** Sends one due report. What has been sent stays sent: a later try only repeats what failed. */
async function execute(runId: string, now: Date) {
  const leaseUntil = new Date(Date.now() + LEASE_MS);
  const { count } = await prisma.reportRun.updateMany({ where: { id: runId, status: { in: ["PENDING", "RETRY", "RUNNING"] }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] }, data: { status: "RUNNING", leaseUntil, attempts: { increment: 1 } } });
  if (!count) return false;
  const run = await prisma.reportRun.findUniqueOrThrow({ where: { id: runId }, include: { schedule: true } });
  const { schedule } = run;
  // A message that was being sent when the server stopped may have arrived, so it is not sent again.
  const results = (run.results as unknown as Result[]).map((r): Result => (r.state === "SENDING" ? { ...r, state: "UNCLEAR", note: "The server stopped while sending. Not repeated, to avoid a second message." } : r));
  const save = (data: Prisma.ReportRunUpdateManyMutationInput = {}) => prisma.reportRun.updateMany({ where: { id: run.id, leaseUntil }, data: { results: results as unknown as Prisma.InputJsonValue, ...data } });
  try {
    const people = await recipientsOf(run.restaurantId, schedule.recipientIds);
    const known = new Map((await prisma.user.findMany({ where: { restaurantId: run.restaurantId, id: { in: schedule.recipientIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    for (const userId of schedule.recipientIds) {
      const to = people.find((p) => p.actor.userId === userId);
      const open = (schedule.channels as ReportChannel[]).filter((c) => !results.some((r) => r.userId === userId && r.channel === c && r.state !== "FAILED"));
      if (!open.length) continue;
      const built = to ? await reportsFor(to.actor, schedule.sections, { from: run.periodFrom, to: run.periodTo }, now) : null;
      for (const channel of open) {
        const at = results.findIndex((r) => r.userId === userId && r.channel === channel);
        if (at >= 0 && !canRetry(results[at].code)) continue;
        const result: Result = { userId, name: to?.actor.name ?? known.get(userId) ?? "Removed account", channel, state: "SENDING", code: null, note: null };
        if (at >= 0) results[at] = result; else results.push(result);
        if (!to || !built) { Object.assign(result, { state: "SKIPPED", note: to ? "This person may no longer see any part of the report" : "This account is no longer active" }); continue; }
        // Someone may have paused or deleted the schedule while it was running.
        if (!(await save()).count || !(await prisma.reportSchedule.findFirst({ where: { id: schedule.id, active: true }, select: { id: true } }))) return false;
        const sent = await sendOne(schedule, channel, to, built, `${schedule.id}:${run.periodKey}`, schedule.sections[0]);
        // A message kept in the demo inbox went as far as a demo message can go.
        Object.assign(result, { state: sent.sent || sent.reason === "DEMO_SANDBOX" ? "SENT" : "FAILED", code: sent.reason ?? null, note: sent.reason ? (NOTES[sent.reason] ?? "The message could not be sent") : null });
        await save();
      }
    }
    const failed = results.filter((r) => r.state === "FAILED");
    const again = failed.some((r) => canRetry(r.code)) && run.attempts < MOST_TRIES;
    const status = again ? "RETRY" : !failed.length && results.some((r) => r.state === "SENT") ? "SENT" : results.some((r) => r.state === "SENT") ? "PARTLY" : results.length && results.every((r) => r.state === "SKIPPED") ? "SKIPPED" : "FAILED";
    await save({ status, leaseUntil: null, nextTryAt: again ? retryAfter(run.attempts, new Date()) : null, finishedAt: again ? null : new Date(), error: null });
    if (status === "SKIPPED") await prisma.reportSchedule.update({ where: { id: schedule.id }, data: { active: false, nextRunAt: null, pausedReason: "None of the recipients may see this report any more." } });
    return true;
  } catch (error) {
    console.error("[REPORT_RUN_ERROR]", error instanceof Error ? error.name : "unknown");
    const again = run.attempts < MOST_TRIES;
    await save({ status: again ? "RETRY" : "FAILED", leaseUntil: null, nextTryAt: again ? retryAfter(run.attempts, new Date()) : null, finishedAt: again ? null : new Date(), error: "The report could not be made." });
    return false;
  }
}

/** Queues what is due and sends it. Safe to call at any time and from several servers: each period of a schedule exists once. */
export async function runDueReports(restaurantId: string, now = new Date()) {
  if (!(await analyticsReady())) return { queued: 0, sent: 0 };
  const due = await prisma.reportSchedule.findMany({ where: { restaurantId, active: true, nextRunAt: { lte: now } } });
  const { timezone } = due.length ? await profileOf(restaurantId) : { timezone: "UTC" };
  let queued = 0;
  for (const s of due) {
    // After a long break only the latest finished period is sent, not every one that was missed.
    const period = coveredPeriod(s.frequency as Frequency, localDay(now, timezone));
    queued += (await prisma.reportRun.createMany({ data: [{ restaurantId, scheduleId: s.id, periodKey: `${s.frequency}:${period.from}`, periodFrom: period.from, periodTo: period.to }], skipDuplicates: true })).count;
    await prisma.reportSchedule.updateMany({ where: { id: s.id, nextRunAt: s.nextRunAt }, data: { nextRunAt: nextRun(timingOf(s), now, timezone) } });
  }
  const open = await prisma.reportRun.findMany({ where: { restaurantId, schedule: { active: true }, OR: [{ status: "PENDING" }, { status: "RETRY", nextTryAt: { lte: now } }, { status: "RUNNING", leaseUntil: { lt: new Date() } }] }, orderBy: { createdAt: "asc" }, take: 20, select: { id: true } });
  let sent = 0;
  for (const run of open) sent += Number(await execute(run.id, now));
  return { queued, sent };
}
const timingOf = (s: Pick<Schedule, "frequency" | "hour" | "weekday" | "monthDay">) => ({ frequency: s.frequency as Frequency, hour: s.hour, weekday: s.weekday, monthDay: s.monthDay }) satisfies Timing;

export async function runAllReports() {
  if (!(await analyticsReady())) return { restaurants: 0, failed: 0 };
  const restaurants = await prisma.restaurant.findMany({ where: { isActive: true }, select: { id: true } });
  const until = Date.now() + 240_000;
  let done = 0, failed = 0, sent = 0;
  for (const { id: own } of restaurants) {
    if (Date.now() > until) break;
    try { sent += (await runDueReports(own)).sent; await scanAlerts(own); done++; } catch { failed++; }
  }
  return { restaurants: restaurants.length, done, sent, failed };
}

const lastRun = new Map<string, number>();
/** Sends due reports while staff have the app open, at most once a minute per server. The cron job covers the rest. */
export function runReportsSoon(restaurantId: string) {
  if (Date.now() - (lastRun.get(restaurantId) ?? 0) < 60_000) return;
  lastRun.set(restaurantId, Date.now());
  after(() => runDueReports(restaurantId).catch(() => undefined));
}

async function sectionsFor(actor: Actor) {
  const tabs = PAGE_KEYS.flatMap((page) => tabsFor(page).filter(([, t]) => !t.tool && can(actor, ...t.any)).map(([tab, t]) => ({ key: `${page}.${tab}`, label: t.label, group: ANALYTICS[page].label })));
  return [...tabs, ...(await savedReports(actor)).map((r) => ({ key: `report:${r.id}`, label: r.name, group: "Saved reports" }))];
}

/** Colleagues may be chosen only by people who manage staff; everyone else can send reports to themselves. */
async function peopleFor(actor: Actor) {
  const users = await prisma.user.findMany({ where: { restaurantId: actor.restaurantId, isActive: true, ...(can(actor, "staff.manage") ? {} : { id: actor.userId }) }, select: { id: true, name: true, email: true, phone: true, role: true, customRole: { select: { name: true } } }, orderBy: { name: "asc" } });
  const rights = await recipientsOf(actor.restaurantId, users.map((u) => u.id));
  return users.map((u) => { const own = rights.find((r) => r.actor.userId === u.id)!.actor; return { id: u.id, name: u.name, role: u.customRole?.name ?? ROLE_LABELS[u.role] ?? u.role, email: u.email, phone: !!u.phone, sections: PAGE_KEYS.flatMap((p) => tabsFor(p).filter(([, t]) => can(own, ...t.any)).map(([t]) => `${p}.${t}`)) }; }).filter((u) => u.sections.length);
}

const input = z.object({
  id: id.optional(), name: z.string().trim().min(1, "Give the schedule a name.").max(80), frequency: z.enum(Object.keys(FREQUENCIES) as [Frequency, ...Frequency[]]), hour: z.coerce.number().int().min(0).max(23), weekday: z.coerce.number().int().min(0).max(6).default(1), monthDay: z.coerce.number().int().min(1).max(31).default(1),
  sections: z.array(z.string().max(80)).min(1, "Choose at least one report.").max(8, "Choose at most eight reports."), channels: z.array(z.enum(Object.keys(REPORT_CHANNELS) as [ReportChannel, ...ReportChannel[]])).min(1, "Choose how to send it."), recipientIds: z.array(id).min(1, "Choose who gets it.").max(20, "Choose at most twenty people."),
});

const visible = (actor: Actor): Prisma.ReportScheduleWhereInput => ({ restaurantId: actor.restaurantId, ...(isOwner(actor.role) || can(actor, "staff.manage") ? {} : { createdById: actor.userId }) });
const own = async (actor: Actor, scheduleId: string) => {
  await requireAnalytics();
  const row = await prisma.reportSchedule.findFirst({ where: { id: scheduleId, ...visible(actor) } });
  if (!row) throw new NotFoundError("This schedule no longer exists.");
  return row;
};
/** Nobody may schedule a report they could not open themselves. */
async function assertSections(actor: Actor, sections: string[]) {
  const allowed = new Set((await sectionsFor(actor)).map((s) => s.key));
  const missing = sections.filter((s) => !allowed.has(s));
  if (missing.length) throw new ForbiddenError(`Your role may not open ${missing.map((s) => tabOf(...(s.split(".") as [string, string]))?.label ?? "one of these reports").join(", ")}.`);
}

export const schedulesResource: Resource = {
  any: READERS,
  read: async (actor) => {
    if (!(await analyticsReady())) return { ready: false, schedules: [], runs: [], sections: [], people: [] };
    const [schedules, sections, people] = await Promise.all([prisma.reportSchedule.findMany({ where: visible(actor), orderBy: { createdAt: "desc" }, take: 50 }), sectionsFor(actor), peopleFor(actor)]);
    const runs = await prisma.reportRun.findMany({ where: { restaurantId: actor.restaurantId, scheduleId: { in: schedules.map((s) => s.id) } }, orderBy: { createdAt: "desc" }, take: 50 });
    return { ready: true, sections, people, me: actor.userId, runs: runs.map((r) => ({ id: r.id, scheduleId: r.scheduleId, from: r.periodFrom, to: r.periodTo, status: r.status, attempts: r.attempts, error: r.error, nextTryAt: r.nextTryAt, at: r.finishedAt ?? r.createdAt, results: r.results as unknown as Result[] })), schedules: schedules.map((s) => ({ id: s.id, name: s.name, ...timingOf(s), sections: s.sections, channels: s.channels as ReportChannel[], recipientIds: s.recipientIds, active: s.active, pausedReason: s.pausedReason, nextRunAt: s.nextRunAt, by: s.createdByName })) };
  },
  actions: {
    save: act(null, input, async (actor, { id: scheduleId, ...data }) => {
      await requireAnalytics();
      await assertSections(actor, data.sections);
      const people = await peopleFor(actor);
      if (data.recipientIds.some((r) => !people.some((p) => p.id === r))) throw new AppError("One of the chosen people cannot receive reports. Choose active staff who may see reports.", 422, "BAD_RECIPIENT");
      const { timezone } = await profileOf(actor.restaurantId);
      const next = { ...data, active: true, pausedReason: null, nextRunAt: nextRun(data, new Date(), timezone) };
      if (scheduleId) { await own(actor, scheduleId); await prisma.reportSchedule.update({ where: { id: scheduleId }, data: next }); }
      else await prisma.reportSchedule.create({ data: { ...next, restaurantId: actor.restaurantId, createdById: actor.userId, createdByName: actor.name ?? "" } });
      await recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: `${scheduleId ? "Changed" : "Added"} the scheduled report "${data.name}" for ${data.recipientIds.length} people`, entityType: "ReportSchedule", entityId: scheduleId ?? data.name });
    }),
    pause: act(null, z.object({ id, active: z.boolean() }), async (actor, { id: scheduleId, active }) => {
      const row = await own(actor, scheduleId);
      const { timezone } = await profileOf(actor.restaurantId);
      await prisma.reportSchedule.update({ where: { id: scheduleId }, data: { active, pausedReason: null, nextRunAt: active ? nextRun(timingOf(row), new Date(), timezone) : null } });
      if (!active) await prisma.reportRun.updateMany({ where: { scheduleId, status: { in: ["PENDING", "RETRY"] } }, data: { status: "CANCELLED", nextTryAt: null, finishedAt: new Date() } });
    }),
    remove: act(null, z.object({ id }), async (actor, { id: scheduleId }) => { const row = await own(actor, scheduleId); await prisma.reportSchedule.delete({ where: { id: row.id } }); }),
    /** Sends the latest finished period to the person who asks, and to nobody else. */
    test: act(null, z.object({ id }), async (actor, { id: scheduleId }) => {
      const row = await own(actor, scheduleId);
      const { timezone } = await profileOf(actor.restaurantId);
      const [me] = await recipientsOf(actor.restaurantId, [actor.userId]);
      const built = me && await reportsFor(me.actor, row.sections, coveredPeriod(row.frequency as Frequency, localDay(new Date(), timezone)), new Date());
      if (!built) throw new ForbiddenError("Your role may not see any part of this report.");
      const sent = await sendOne({ name: `${row.name} (test)`, restaurantId: actor.restaurantId }, "EMAIL", me, built, "test");
      if (!sent.sent) throw new AppError(`The test was not sent. ${NOTES[sent.reason ?? ""] ?? "The message could not be sent"}.`, 502, "NOT_SENT");
      return { note: sent.reason ? NOTES[sent.reason] : "Sent to your email address." };
    }),
  },
};
