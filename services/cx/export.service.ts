import "server-only";
import { z } from "zod";
import { toCsv } from "@/lib/csv";
import { recordStaffActivitySafe } from "@/lib/activity";
import { complaintStatusLabel } from "@/lib/cx/complaints";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { createPdf, pdfResponse, type PdfBlock } from "@/lib/pdf";
import { prisma } from "@/lib/prisma";
import { safeTimeZone } from "@/lib/timezone";
import { complaintAnalytics } from "./analytics.service";
import { complaintWhere, listComplaintsSchema, type Viewer } from "./complaint.service";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-01-31.").optional();
const rangeSchema = z.object({ start: day, end: day });

/** Whole days on the restaurant's clock. The last 30 days when none are given. */
export async function rangeOf(restaurantId: string, params: Record<string, string>) {
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const { start, end } = rangeSchema.parse(params);
  const last = end ?? localDay(new Date(), timezone);
  const first = start ?? addDays(last, -29);
  return { from: startOfDay(first, timezone), to: startOfDay(addDays(last, 1), timezone) };
}

const LIMIT = 5000;

export async function exportComplaints(viewer: Viewer, params: Record<string, string>) {
  const { format, report } = z.object({ format: z.enum(["csv", "pdf"]).default("csv"), report: z.enum(["list", "analytics"]).default("list") }).parse(params);
  const { restaurantId } = viewer;
  const restaurant = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, currency: true, timezone: true } });
  const when = (date: Date | null) =>
    date ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: safeTimeZone(restaurant.timezone) }).format(date) : "";
  const range = params.start || params.end || report === "analytics" ? await rangeOf(restaurantId, params) : null;
  const reply = (columns: string[], rows: (string | number | null)[][], blocks: () => PdfBlock[]) => {
    const name = `complaints-${report}-${localDay(new Date(), restaurant.timezone)}`;
    if (format === "pdf") return pdfResponse(name, createPdf(`${restaurant.name} complaints`, [{ kind: "title", text: `${restaurant.name} - Complaints` }, { kind: "small", text: `Created ${when(new Date())}. Confidential: for staff only.` }, { kind: "line" }, ...blocks()]));
    return new Response(`\ufeff${toCsv(columns, rows)}`, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "private, no-store" },
    });
  };
  await recordStaffActivitySafe(prisma, { restaurantId, userId: viewer.userId, action: `Exported complaints (${report}, ${format})`, entityType: "Complaint" });

  if (report === "analytics") {
    const data = await complaintAnalytics(restaurantId, range!);
    const groups = { Dish: data.dishes, Category: data.categories, Station: data.stations, Zone: data.zones, Channel: data.channels, Time: data.periods };
    const rows = Object.entries(groups).flatMap(([group, list]) => list.map((t) => [group, t.name, t.complaints, t.orders, t.rate]));
    return reply(["Group", "Name", "Complaints", "Orders", "Rate %"], rows, () =>
      Object.entries(groups).flatMap(([group, list]) => [
        { kind: "heading" as const, text: `By ${group.toLowerCase()}` },
        ...(list.length ? list.map((t) => ({ kind: "row" as const, label: t.name, value: `${t.complaints}${t.orders === null ? "" : ` of ${t.orders} orders (${t.rate ?? "-"}%)`}` })) : [{ kind: "text" as const, text: "No complaints in this period." }]),
      ]),
    );
  }

  const list = await prisma.complaint.findMany({
    where: { AND: [complaintWhere(viewer, listComplaintsSchema.parse(params)), range ? { createdAt: { gte: range.from, lt: range.to } } : {}] },
    orderBy: { createdAt: "desc" }, take: LIMIT, include: { recoveries: { where: { status: { in: ["APPROVED", "COMPLETED"] } }, select: { value: true } } },
  });
  const cost = (row: (typeof list)[number]) => row.recoveries.reduce((sum, r) => sum + Number(r.value), 0);
  return reply(
    ["Reference", "Created", "Title", "Category", "Priority", "Status", "Channel", "Customer", "Phone", "Dish", "Due", "Resolved", "Compensation"],
    list.map((c) => [c.reference, when(c.createdAt), c.title, c.category, c.priority, complaintStatusLabel(c.status), c.source, c.contactName, c.contactPhone, c.dishName, when(c.dueAt), when(c.resolvedAt), cost(c)]),
    () => list.length
      ? list.flatMap((c) => [
          { kind: "heading" as const, text: `${c.reference} - ${c.title}` },
          { kind: "row" as const, label: "Status and priority", value: `${complaintStatusLabel(c.status)}, ${c.priority}` },
          { kind: "row" as const, label: "Category", value: c.category },
          { kind: "row" as const, label: "Created", value: when(c.createdAt) },
          { kind: "row" as const, label: "Customer", value: c.contactName ?? "Not given" },
          ...(cost(c) ? [{ kind: "row" as const, label: "Compensation", value: `${restaurant.currency} ${cost(c)}` }] : []),
          { kind: "text" as const, text: c.description.slice(0, 600) },
        ])
      : [{ kind: "text" as const, text: "No complaints match." }],
  );
}
