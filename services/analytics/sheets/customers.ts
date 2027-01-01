import "server-only";
import { Prisma } from "@prisma/client";
import { growth } from "@/lib/analytics/growth";
import { col, count, kpi, money, share, sheet, type Notice, type Row, type Sheet } from "@/lib/analytics/sheet";
import { mean } from "@/lib/analytics/sums";
import { isOpenComplaint } from "@/lib/cx/complaints";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { localDay } from "@/lib/finance/period";
import { CAMPAIGN_STATUSES, type CampaignStatus } from "@/lib/loyalty/campaigns";
import { prisma } from "@/lib/prisma";
import { complaintAnalytics } from "@/services/cx/analytics.service";
import { cxReady } from "@/services/cx/ready";
import { getOverview } from "@/services/loyalty/overview.service";
import { loyaltyReady } from "@/services/loyalty/ready";
import { grainFor, timeline } from "@/lib/analytics/buckets";
import type { Scope, Sees } from "../context";
import { cohorts, customerRows, guestRating, identityCoverage, summarizeCustomers, visitGaps, type CustomerRow } from "../customers.service";
import { IS_ORDER, IS_SOLD, SOLD_AT, zoned } from "../facts.service";

const INACTIVE_DAYS = 60;
const CHANNEL = [["dineIn", "Dine-in"], ["takeaway", "Takeaway"], ["delivery", "Delivery"]] as const;
const preferred = (r: CustomerRow) => CHANNEL.toSorted(([a], [b]) => r[b] - r[a])[0][1];

export async function customerSheet(scope: Scope, sees: Sees): Promise<Sheet> {
  const { restaurantId, window, profile, now } = scope;
  const [rows, old, coverage, gaps, rating, ratingBefore, favourites, days] = await Promise.all([
    customerRows(restaurantId, window, window.previous), customerRows(restaurantId, window.previous), identityCoverage(restaurantId, window), visitGaps(restaurantId, window, profile.timezone), guestRating(restaurantId, window), guestRating(restaurantId, window.previous),
    prisma.$queryRaw<{ id: string; dish: string }[]>`
      SELECT DISTINCT ON (x.id) x.id, x.dish FROM (SELECT o."customerId" AS id, i."nameSnapshot" AS dish, SUM(i.quantity) AS n FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id WHERE o."restaurantId" = ${restaurantId} AND o."customerId" IS NOT NULL AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} < ${window.end} GROUP BY 1, 2) x ORDER BY x.id, x.n DESC, x.dish`,
    prisma.$queryRaw<{ day: string; fresh: number; known: number; guests: number }[]>`
      SELECT to_char(${zoned(SOLD_AT, profile.timezone)}, 'YYYY-MM-DD') AS day, COUNT(*) FILTER (WHERE o."customerId" IS NULL)::int AS guests,
        COUNT(*) FILTER (WHERE o."customerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Order" p WHERE p."customerId" = o."customerId" AND p.id <> o.id AND p.status IN ('SERVED', 'COMPLETED') AND p."orderNumber" NOT LIKE 'FREE-%' AND NOT starts_with(p.id, 'free_') AND COALESCE(p."servedAt", p."completedAt", p."updatedAt") < ${SOLD_AT}))::int AS fresh,
        COUNT(o."customerId")::int AS known
      FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end} GROUP BY 1`,
  ]);
  const s = summarizeCustomers(rows), before = summarizeCustomers(old);
  const seen = rows.filter((r) => r.now > 0).sort((a, b) => b.spent - a.spent);
  const inactive = rows.filter((r) => now.getTime() - r.last.getTime() > INACTIVE_DAYS * 86_400_000).length;
  const dish = new Map(favourites.map((f) => [f.id, f.dish]));
  const average = (list: CustomerRow[], key: "spent" | "now") => { const own = list.filter((r) => r.now > 0); return own.length ? roundMoney(mean(own.map((r) => r[key]))!) : null; };
  const notices: Notice[] = coverage.anonymous ? [{ tone: "info", text: `${coverage.anonymous.toLocaleString("en-US")} of ${coverage.orders.toLocaleString("en-US")} orders came from guests who did not give a name or number. They are counted as orders, never as separate customers.` }] : [];
  return sheet({
    notices,
    cards: [
      kpi("identified", "Known customers served", "NUMBER", s.identified, "Different customers with a served order in this period.", { previous: before.identified }), kpi("new", "New customers", "NUMBER", s.fresh, "Known customers whose first order was in this period.", { previous: before.fresh }),
      kpi("returning", "Returning customers", "NUMBER", s.old, "Known customers who had already ordered before this period.", { previous: before.old }), kpi("repeat", "Repeat rate", "PERCENT", s.repeatRate, "Known customers of this period with at least two orders so far.", { previous: before.repeatRate }),
      kpi("spend", "Average spend per customer", "MONEY", average(rows, "spent"), "Net spend of known customers in this period, before refunds.", { previous: average(old, "spent") }), kpi("frequency", "Orders per customer", "NUMBER", average(rows, "now"), "Served orders of known customers in this period.", { previous: average(old, "now") }),
      kpi("gap", "Days between visits", "DAYS", gaps.median === null ? null : roundMoney(gaps.median), "The middle time between two visits. Several orders on one day are one visit."), kpi("inactive", "Inactive customers", "NUMBER", inactive, `Known customers without an order in the last ${INACTIVE_DAYS} days.`, { lowerIsBetter: true }),
      kpi("coverage", "Orders with a known customer", "PERCENT", coverage.share, "The larger this share, the more the customer figures say about all your guests."), kpi("rating", "Guest rating", "RATING", rating.rating, `Average of ${rating.reviews} review${rating.reviews === 1 ? "" : "s"} in this period, out of 5.`, { previous: ratingBefore.rating }),
    ],
    charts: [
      { id: "visits", title: "Orders by kind of guest", type: "columns", unit: "NUMBER", series: [{ key: "returning", label: "Returning" }, { key: "fresh", label: "First order" }, { key: "guests", label: "Name not given" }], rows: timeline(days, window, grainFor(window.days), { returning: (d) => d.known - d.fresh, fresh: (d) => d.fresh, guests: (d) => d.guests }) },
      { id: "channels", title: "Preferred way to order", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Customers" }], rows: CHANNEL.map(([key, label]) => ({ at: key, label, value: seen.filter((r) => preferred(r) === label).length })), empty: "No known customers in this period." },
    ],
    tables: [{
      id: "customers", title: "Best customers of this period", empty: "No known customers in this period.", note: sees.customers ? "The first 200 by spend." : "Names are hidden because your role may not see customer details.",
      columns: [col("name", "Customer"), count("now", "Orders"), money("spent", "Spent"), count("orders", "Orders so far"), money("spend", "Spent so far"), col("last", "Last order", "DATE"), col("channel", "Usually"), col("dish", "Favourite dish")],
      rows: seen.slice(0, 200).map((r, i): Row => ({ id: sees.customers ? r.id : `c${i}`, name: sees.customers ? r.name || "No name" : `Customer ${i + 1}`, now: r.now, spent: roundMoney(r.spent), orders: r.orders, spend: roundMoney(r.spend), last: localDay(r.last, profile.timezone), channel: preferred(r), dish: dish.get(r.id) ?? "" })),
    }],
  });
}

export async function retentionSheet(scope: Scope): Promise<Sheet> {
  const { restaurantId, window, profile, now } = scope;
  const [rows, old, groups, gaps] = await Promise.all([
    customerRows(restaurantId, window, window.previous), customerRows(restaurantId, window.previous, { start: new Date(window.previous.start.getTime() - (window.start.getTime() - window.previous.start.getTime())), end: window.previous.start }), cohorts(restaurantId, window.end, profile.timezone), visitGaps(restaurantId, window, profile.timezone),
  ]);
  const s = summarizeCustomers(rows), before = summarizeCustomers(old);
  const days = (r: CustomerRow) => (Math.min(now.getTime(), window.end.getTime()) - r.last.getTime()) / 86_400_000;
  const steps: [string, number, number][] = [["Within 30 days", 0, 30], ["31 to 60 days ago", 30, 60], ["61 to 90 days ago", 60, 90], ["More than 90 days ago", 90, Infinity]];
  const longest = Math.min(6, Math.max(0, ...groups.flatMap((g) => g.months.map((m) => m.month))));
  const lastMonth = localDay(new Date(Math.min(now.getTime(), window.end.getTime() - 1)), profile.timezone).slice(0, 7);
  const reached = (cohort: string, month: number) => { const [y, m] = cohort.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + month, 1)).toISOString().slice(0, 7) <= lastMonth; };
  const enough = s.earlier >= 10;
  return sheet({
    notices: enough || !s.earlier ? [] : [{ tone: "info", text: `Only ${s.earlier} known customers ordered in the period before, so these percentages can jump a lot.` }],
    cards: [
      kpi("retention", "Came back", "PERCENT", s.retention, "Known customers of the period before who ordered again in this one.", { previous: before.retention }), kpi("kept", "Customers who came back", "NUMBER", s.kept, `Out of ${s.earlier} customers of the period before.`),
      kpi("lost", "Did not come back yet", "NUMBER", s.earlier - s.kept, "Customers of the period before without an order in this one.", { lowerIsBetter: true }), kpi("repeat", "Repeat rate", "PERCENT", s.repeatRate, "Known customers of this period with at least two orders so far.", { previous: before.repeatRate }),
      kpi("gap", "Average days between visits", "DAYS", gaps.average === null ? null : roundMoney(gaps.average), `Worked out from ${gaps.gaps} return visits.`),
    ],
    charts: [{ id: "recency", title: "When customers last ordered", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Customers" }], rows: steps.map(([label, from, to]) => ({ at: label, label, value: rows.filter((r) => days(r) >= from && days(r) < to).length })), empty: "No known customers yet." }],
    tables: [
      { id: "cohorts", title: "Customers by the month of their first order", note: "How many of them ordered again in each later month. A blank month has not happened yet.", empty: "No known customers yet.",
        columns: [col("name", "First order"), count("size", "Customers"), ...Array.from({ length: longest }, (_, i) => share(`m${i + 1}`, `After ${i + 1} month${i ? "s" : ""}`))],
        rows: groups.map((g): Row => ({ id: g.cohort, name: g.cohort, size: g.size, ...Object.fromEntries(Array.from({ length: longest }, (_, i) => [`m${i + 1}`, reached(g.cohort, i + 1) ? (g.months.find((m) => m.month === i + 1)?.share ?? 0) : null])) })) },
    ],
  });
}

export const BENEFITS = { HAPPY_HOUR: "Happy hour", LEVEL: "Member level discount", COUPON: "Coupons", VOUCHER: "Reward vouchers", POINTS: "Points used as money", STAFF: "Discount by staff" } as const;

/** Price reductions on served orders by what caused them. They are already inside the discounts of the sales pages. */
export const benefitRows = (scope: Scope) => prisma.$queryRaw<{ kind: keyof typeof BENEFITS; orders: number; amount: number }[]>`
  SELECT b.kind, COUNT(DISTINCT o.id)::int AS orders, SUM(b.amount)::float8 AS amount
  FROM "OrderBenefit" b JOIN "Order" o ON o.id = b."orderId" WHERE o."restaurantId" = ${scope.restaurantId} AND b.status = 'USED' AND ${IS_SOLD} AND ${SOLD_AT} >= ${scope.window.start} AND ${SOLD_AT} < ${scope.window.end} GROUP BY 1 ORDER BY 3 DESC`;

const notReady = (name: string, file: string) => sheet({ notices: [{ tone: "warning", text: `${name} needs a database update (prisma/${file}).` }] });

export async function loyaltySheet(scope: Scope): Promise<Sheet> {
  if (!(await loyaltyReady())) return notReady("Loyalty analytics", "phase07.sql");
  const { window } = scope;
  const [o, benefits] = await Promise.all([getOverview(scope.restaurantId, { period: "custom", from: window.from, to: window.to }, scope.now), benefitRows(scope)]);
  const { current: c, previous: p, charts } = o;
  const label = (at: string) => ({ at, label: at });
  const given = (kinds: string[]) => sumMoney(benefits.filter((b) => kinds.includes(b.kind)).map((b) => b.amount));
  return sheet({
    notices: o.enabled ? [] : [{ tone: "info", text: "The loyalty program is switched off. Earlier activity is still shown." }],
    cards: [
      kpi("members", "Members", "NUMBER", o.now.totalMembers, "All members today."), kpi("new", "New members", "NUMBER", c.newMembers, "Joined in this period.", { previous: p.newMembers }), kpi("active", "Active members", "NUMBER", c.activeMembers, "Members with a completed order in this period.", { previous: p.activeMembers }),
      kpi("issued", "Points earned", "NUMBER", c.issued, "Given for orders, bonuses and corrections.", { previous: p.issued }), kpi("redeemed", "Points used", "NUMBER", c.redeemed, "Exchanged for rewards or used on a bill, minus points returned.", { previous: p.redeemed }), kpi("expired", "Points expired", "NUMBER", c.expired, "Points that ran out unused.", { previous: p.expired }),
      kpi("cost", "Cost of rewards", "MONEY", given(["VOUCHER", "POINTS", "LEVEL"]), "What rewards, points and member levels took off served bills. This amount is already inside the discounts.", { lowerIsBetter: true }),
      kpi("open", "Value of unused points", "MONEY", o.now.outstandingValue, o.now.valueIsSet ? "All open points at the value set in the loyalty settings." : "An estimate: open points at the average value of your rewards.", o.now.valueIsSet ? {} : { caution: "Estimate" }),
      kpi("referrals", "Successful referrals", "NUMBER", c.referrals, "Invited friends whose first order was completed.", { previous: p.referrals }),
    ],
    charts: [
      { id: "points", title: "Points earned and used", type: "columns", unit: "NUMBER", series: [{ key: "issued", label: "Earned" }, { key: "redeemed", label: "Used" }], rows: charts.points.map((r) => ({ ...label(r.at), issued: r.issued, redeemed: r.redeemed })) },
      { id: "growth", title: "New members per month", type: "columns", unit: "NUMBER", series: [{ key: "members", label: "New members" }], rows: charts.growth.map((r) => ({ ...label(r.at), members: r.members })) },
      { id: "levels", title: "Members by level", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Members" }], rows: charts.levels.map((l) => ({ ...label(l.name), value: l.members })), empty: "No members yet." },
    ],
    tables: [
      { id: "benefits", title: "What was given on served orders", note: "Free dishes count at the price taken off the bill.", empty: "No offers or rewards were used on served orders in this period.", columns: [col("name", "Kind"), count("orders", "Orders"), money("amount", "Taken off bills")], rows: benefits.map((b) => ({ id: b.kind, name: BENEFITS[b.kind] ?? b.kind, orders: b.orders, amount: b.amount })), total: { amount: sumMoney(benefits.map((b) => b.amount)) } },
      { id: "rewards", title: "Most used rewards", empty: "No rewards were used in this period.", columns: [col("name", "Reward"), count("used", "Used")], rows: charts.topRewards.map((r) => ({ id: r.name, ...r })) },
    ],
  });
}

export async function campaignSheet(scope: Scope, sees: Sees): Promise<Sheet> {
  if (!(await loyaltyReady())) return notReady("Campaign analytics", "phase07.sql");
  const { restaurantId, window, profile } = scope;
  const range = Prisma.sql`c."restaurantId" = ${restaurantId} AND c."startedAt" IS NOT NULL AND c."startedAt" < ${window.end}`;
  const [campaigns, results] = await Promise.all([
    prisma.$queryRaw<{ id: string; name: string; status: string; at: Date; recipients: number; sent: number; read: number; failed: number }[]>`
      SELECT c.id, c.name, c.status, c."startedAt" AS at, COUNT(DISTINCT m."customerId")::int AS recipients, COUNT(*) FILTER (WHERE m.status = 'SENT')::int AS sent, COUNT(m."readAt")::int AS read, COUNT(*) FILTER (WHERE m.status = 'FAILED')::int AS failed
      FROM "Campaign" c JOIN "MarketingMessage" m ON m."campaignId" = c.id WHERE ${range} AND m."createdAt" >= ${window.start} AND m."createdAt" < ${window.end} GROUP BY 1 ORDER BY 4 DESC`,
    // One order counts for one campaign: the latest one whose coupon it used and whose message its customer had received.
    prisma.$queryRaw<{ id: string; orders: number; customers: number; sales: number; discount: number; cost: number; costed: number }[]>`
      SELECT id, COUNT(*)::int AS orders, COUNT(DISTINCT "customerId")::int AS customers, SUM(sales)::float8 AS sales, SUM(discount)::float8 AS discount, COALESCE(SUM(cost), 0)::float8 AS cost, COUNT(cost)::int AS costed FROM (
        SELECT DISTINCT ON (o.id) c.id, o.id AS "orderId", b."customerId", (o."totalAmount" - o."taxAmount") AS sales, b.amount AS discount,
          (SELECT SUM(s.cost) FROM "OrderItem" i JOIN "OrderStock" s ON s."orderItemId" = i.id AND s.state = 'CONSUMED' AND s.cost > 0 WHERE i."orderId" = o.id) AS cost
        FROM "Campaign" c JOIN "OrderBenefit" b ON b."refId" = c."offerId" AND b.kind = 'COUPON' AND b.status = 'USED' AND b."createdAt" >= c."startedAt" JOIN "Order" o ON o.id = b."orderId"
        WHERE ${range} AND o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end}
          AND EXISTS (SELECT 1 FROM "MarketingMessage" m WHERE m."campaignId" = c.id AND m."customerId" = b."customerId" AND m.status = 'SENT' AND m."sentAt" <= o."createdAt")
        ORDER BY o.id, c."startedAt" DESC
      ) x GROUP BY 1`,
  ]);
  const missing = results.filter((r) => !campaigns.some((c) => c.id === r.id));
  const extra = missing.length ? await prisma.campaign.findMany({ where: { restaurantId, id: { in: missing.map((m) => m.id) } }, select: { id: true, name: true, status: true, startedAt: true } }) : [];
  const all = [...campaigns, ...extra.map((c) => ({ id: c.id, name: c.name, status: c.status, at: c.startedAt!, recipients: 0, sent: 0, read: 0, failed: 0 }))];
  const costs = sees.profit || sees.costs;
  const rows = all.map((c): Row => {
    const r = results.find((x) => x.id === c.id);
    return { id: c.id, name: c.name, state: CAMPAIGN_STATUSES[c.status as CampaignStatus] ?? c.status, started: localDay(c.at, profile.timezone), recipients: c.recipients, sent: c.sent, read: c.read, failed: c.failed, orders: r?.orders ?? 0, conversion: percent(r?.customers ?? 0, c.recipients), sales: r?.sales ?? 0, discount: r?.discount ?? 0, ...(costs ? { contribution: r && r.costed === r.orders ? roundMoney(r.sales - r.cost) : null } : {}) };
  });
  const sum = (key: "sales" | "discount" | "orders") => sumMoney(results.map((r) => r[key]));
  return sheet({
    notices: [{ tone: "info", text: "An order is linked to a campaign only when a customer who had received its message used its coupon. That shows a connection, not proof: some of them would have come anyway. Orders without the coupon are never credited to a campaign." }],
    cards: [
      kpi("campaigns", "Campaigns in this period", "NUMBER", all.length, "Campaigns that sent messages or had a coupon used in this period."), kpi("sent", "Messages sent", "NUMBER", all.reduce((s, c) => s + c.sent, 0), "Accepted by the email, WhatsApp or in-app channel. Whether an email was opened is not known."),
      kpi("orders", "Linked orders", "NUMBER", sum("orders"), "Served orders that used a campaign's coupon after its message was sent."), kpi("sales", "Linked sales", "MONEY", sum("sales"), "Net value of those orders. The discount is already taken off."), kpi("discount", "Cost of the coupons", "MONEY", sum("discount"), "What the campaign coupons took off those orders.", { lowerIsBetter: true }),
    ],
    charts: [{ id: "sales", title: "Linked sales by campaign", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Linked sales" }], rows: rows.filter((r) => Number(r.sales)).slice(0, 10).map((r) => ({ at: r.id, label: String(r.name), value: Number(r.sales) })), empty: "No orders are linked to a campaign in this period." }],
    tables: [{ id: "campaigns", title: "Campaigns", empty: "No campaign was active in this period.", note: "Read counts only in-app messages.", columns: [col("name", "Campaign"), col("state", "State"), col("started", "Started", "DATE"), count("recipients", "Recipients"), count("sent", "Sent"), count("read", "Read"), count("failed", "Failed"), count("orders", "Linked orders"), share("conversion", "Used the coupon"), money("sales", "Linked sales"), money("discount", "Coupon cost"), ...(costs ? [money("contribution", "Left after ingredients")] : [])], rows }],
  });
}

const WHERE_FROM: Record<string, string> = { REVIEW: "Guest review", GUEST_REVIEW: "Guest review", QR_FORM: "Complaint form", IN_PERSON: "In person", PHONE: "Phone", WHATSAPP: "WhatsApp", EMAIL: "Email", DELIVERY: "Delivery", POS: "Till", MANAGER_OBSERVATION: "Noticed by a manager", OTHER: "Other" };

export async function complaintSheet(scope: Scope): Promise<Sheet> {
  if (!(await cxReady())) return notReady("Complaint analytics", "phase06.sql");
  const { restaurantId, window } = scope;
  const select = { id: true, reviewId: true, source: true, status: true, priority: true, createdAt: true, firstResponseAt: true, resolvedAt: true, reopenedAt: true } as const;
  const where = (range: { start: Date; end: Date }) => ({ restaurantId, onHold: false, createdAt: { gte: range.start, lt: range.end } });
  const [data, rows, old, before, recoveries] = await Promise.all([
    complaintAnalytics(restaurantId, { from: window.start, to: window.end }), prisma.complaint.findMany({ where: where(window), select }), prisma.complaint.findMany({ where: where(window.previous), select }),
    complaintAnalytics(restaurantId, { from: window.previous.start, to: window.previous.end }), prisma.serviceRecovery.findMany({ where: { restaurantId, status: { in: ["APPROVED", "COMPLETED"] }, createdAt: { gte: window.start, lt: window.end } }, select: { value: true } }),
  ]);
  const waits = (list: typeof rows, at: "firstResponseAt" | "resolvedAt") => { const all = list.flatMap((r) => (r[at] ? [(r[at]!.getTime() - r.createdAt.getTime()) / 60_000] : [])); return all.length ? Math.round(mean(all)!) : null; };
  const hours = (value: number | null) => (value === null ? null : Math.round(value / 6) / 10);
  const { totals: t } = data;
  const tally = (id: string, title: string, list: (typeof data)["dishes"], first: string) => ({ id, title, empty: "No complaints in this period.", columns: [col("name", first), count("complaints", "Complaints"), count("orders", "Orders"), col("rate", "Per 100 orders", "NUMBER")], rows: list.map((r) => ({ id: r.name, ...r })) });
  return sheet({
    notices: [{ tone: "info", text: "A review and the complaint made from it are one complaint here. Staff notes are never part of a report." }],
    cards: [
      kpi("total", "Complaints", "NUMBER", rows.length, "Complaints received in this period.", { previous: old.length, lowerIsBetter: true, href: "/dashboard/complaints" }), kpi("rate", "Complaints per 100 orders", "NUMBER", t.rate, "Compared with every order that was not cancelled.", { previous: before.totals.rate, lowerIsBetter: true }),
      kpi("reviews", "From guest reviews", "NUMBER", rows.filter((r) => r.reviewId).length, "Made from a review that a guest left.", { previous: old.filter((r) => r.reviewId).length, lowerIsBetter: true }), kpi("manual", "From guests or staff directly", "NUMBER", rows.filter((r) => !r.reviewId).length, "Reported on a form, at the table or by staff.", { previous: old.filter((r) => !r.reviewId).length, lowerIsBetter: true }),
      kpi("open", "Not resolved yet", "NUMBER", rows.filter((r) => isOpenComplaint(r.status)).length, "Complaints of this period that are still open.", { lowerIsBetter: true, href: "/dashboard/complaints" }), kpi("critical", "Critical", "NUMBER", rows.filter((r) => r.priority === "CRITICAL").length, "Complaints with the highest priority.", { previous: old.filter((r) => r.priority === "CRITICAL").length, lowerIsBetter: true }),
      kpi("first", "Time to first answer", "MINUTES", waits(rows, "firstResponseAt"), "Average over answered complaints.", { previous: waits(old, "firstResponseAt"), lowerIsBetter: true }), kpi("resolve", "Time to resolve", "HOURS", hours(waits(rows, "resolvedAt")), "Average over resolved complaints.", { previous: hours(waits(old, "resolvedAt")), lowerIsBetter: true }),
      kpi("cost", "Cost of making it right", "MONEY", sumMoney(recoveries.map((r) => r.value)), "Value of approved discounts, refunds, free dishes and gifts.", { lowerIsBetter: true }), kpi("returned", "Came back after complaining", "PERCENT", t.returnRate, "Known customers with a complaint who ordered again later."),
      kpi("satisfied", "Said they were satisfied", "PERCENT", t.recoveryRate, "Out of the customers who answered after their complaint was resolved."),
    ],
    charts: [
      { id: "days", title: "Complaints over time", type: "columns", unit: "NUMBER", series: [{ key: "complaints", label: "Complaints" }], rows: timeline(data.days, window, grainFor(window.days), { complaints: (d) => d.complaints }), empty: "No complaints in this period." },
      { id: "groups", title: "What they were about", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Complaints" }], rows: data.groups.map((g) => ({ at: g.name, label: g.name, value: g.complaints })), empty: "No complaints in this period." },
    ],
    tables: [
      { ...tally("dishes", "Dishes with complaints", data.dishes, "Dish"), note: data.recurring.length ? `Seen repeatedly: ${data.recurring.map((d) => d.name).join(", ")}.` : undefined }, tally("categories", "Problems", data.categories, "Problem"), tally("channels", "By order type", data.channels, "Order type"), tally("stations", "By kitchen station", data.stations, "Station"),
      { id: "sources", title: "Where they came from", empty: "No complaints in this period.", columns: [col("name", "Source"), count("complaints", "Complaints"), share("share", "Share"), share("change", "Change")], rows: [...Map.groupBy(rows, (r) => (r.reviewId ? "REVIEW" : r.source))].map(([key, list]) => ({ id: key, name: WHERE_FROM[key] ?? "Other", complaints: list.length, share: percent(list.length, rows.length), change: growth(list.length, old.filter((r) => (r.reviewId ? "REVIEW" : r.source) === key).length).change })) },
    ],
  });
}
