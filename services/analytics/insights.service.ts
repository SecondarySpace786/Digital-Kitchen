import "server-only";
import { RULES } from "@/lib/analytics/alerts";
import { CHANNELS, type Channel } from "@/lib/analytics/channels";
import { growth } from "@/lib/analytics/growth";
import { hrefOf, type PageKey } from "@/lib/analytics/pages";
import { show, type Unit } from "@/lib/analytics/sheet";
import { WEEKDAYS, weekdayOf } from "@/lib/analytics/sums";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { cxReady } from "@/services/cx/ready";
import { complaintAnalytics } from "@/services/cx/analytics.service";
import { listAlerts } from "./alerts.service";
import type { Scope, Sees } from "./context";
import { dishProfits } from "./dishes.service";
import { salesRows } from "./facts.service";
import { measuresOf } from "./measures.service";
import { supplierSheet } from "./sheets/operations";
import { targetRows } from "./targets.service";

export interface Insight { id: string; tone: "good" | "bad" | "info"; text: string; /** The figures the sentence is based on. */ detail: string; href: string; weight: number }

/** Plain sentences about what changed. Each one repeats figures that its link shows, and suggests nothing by itself. */
export async function insightsOf(scope: Scope, sees: Sees): Promise<Insight[]> {
  const { restaurantId, window, profile, actor, now } = scope;
  const zone = profile.timezone;
  const period: Record<string, string> = window.key === "custom" ? { period: "custom", from: window.from, to: window.to } : { period: window.key };
  const link = (page: PageKey, tab: string) => hrefOf(page, tab, period);
  const say = (value: number | null, unit: Unit = "MONEY") => show(value, unit, profile.currency);
  const [measures, old] = [measuresOf(restaurantId, window, zone), measuresOf(restaurantId, window.previous, zone)];
  const list: Insight[] = [];
  const add = (id: string, tone: Insight["tone"], weight: number, text: string, detail: string, href: string) => list.push({ id, tone, text, detail, href, weight });
  const against = "the period before";

  const [rows, before, dishes, waste, wasteBefore, customers, prices, targets, alerts, complaints] = await Promise.all([
    salesRows(restaurantId, window, zone), salesRows(restaurantId, window.previous, zone), sees.profit || sees.costs ? dishProfits(restaurantId, window) : [], sees.costs ? measures.waste() : null, sees.costs ? old.waste() : null,
    measures.customers(), sees.costs ? supplierSheet(scope) : null, targetRows(actor, now, true), listAlerts(actor), sees.complaints && (await cxReady()) ? complaintAnalytics(restaurantId, { from: window.start, to: window.end }) : null,
  ]);
  const net = sumMoney(rows.map((r) => r.net)), netBefore = sumMoney(before.map((r) => r.net));
  const sales = growth(net, netBefore);
  if (sales.change !== null && Math.abs(sales.change) >= 1) add("sales", sales.change > 0 ? "good" : "bad", Math.abs(sales.change), `Net sales ${sales.change > 0 ? "grew" : "fell"} by ${Math.round(Math.abs(sales.change))}%.`, `${say(net)} against ${say(netBefore)} in ${against}.`, link("sales", "overview"));

  const channels = (Object.keys(CHANNELS) as Channel[]).map((key) => ({ key, ...growth(sumMoney(rows.filter((r) => r.channel === key).map((r) => r.net)), sumMoney(before.filter((r) => r.channel === key).map((r) => r.net))) })).filter((c) => c.change !== null && Math.abs(c.change) >= 10 && Math.abs(c.difference) >= netBefore * 0.02);
  for (const c of channels) add(`channel:${c.key}`, c.change! > 0 ? "good" : "bad", Math.abs(c.difference) / Math.max(1, netBefore) * 100, `${CHANNELS[c.key]} sales ${c.change! > 0 ? "grew" : "fell"} by ${Math.round(Math.abs(c.change!))}%.`, `${say(c.value)} against ${say(c.previous)} in ${against}.`, link("sales", "overview"));

  if (window.days >= 14 && rows.length) {
    const days = [...Map.groupBy(rows, (r) => r.day)].map(([day, own]) => ({ day, net: sumMoney(own.map((r) => r.net)) }));
    const weekday = [...Map.groupBy(days, (d) => weekdayOf(d.day))].filter(([, own]) => own.length >= 2).map(([w, own]) => ({ name: WEEKDAYS[w], average: roundMoney(own.reduce((s, d) => s + d.net, 0) / own.length) })).sort((a, b) => b.average - a.average);
    if (weekday.length >= 5) add("weekday", "info", 3, `${weekday[0].name} is your strongest day.`, `${say(weekday[0].average)} on average per open day. ${weekday.at(-1)!.name} is the weakest with ${say(weekday.at(-1)!.average)}.`, link("sales", "peak"));
  }

  const losing = dishes.filter((d) => d.quantity > 0 && d.contribution !== null && d.contribution < 0);
  if (losing.length) add("losing", "bad", 25 + losing.length, `${losing.length === 1 ? `${losing[0].name} was` : `${losing.length} dishes were`} sold below the cost of ingredients and packaging.`, `Together ${say(sumMoney(losing.map((d) => d.contribution)))}: ${losing.slice(0, 3).map((d) => d.name).join(", ")}${losing.length > 3 ? " and others" : ""}.`, link("menu", "dishes"));
  const unknown = dishes.filter((d) => d.quantity > 0 && d.cost === "MISSING" && d.kind === "DISH");
  if (unknown.length) add("costs", "info", 8, `${unknown.length} sold dish${unknown.length === 1 ? " has" : "es have"} no known cost.`, `Add a recipe and ingredient prices for ${unknown.slice(0, 3).map((d) => d.name).join(", ")}${unknown.length > 3 ? " and others" : ""}.`, link("menu", "recipes"));

  if (waste && wasteBefore) {
    const w = growth(waste.waste, wasteBefore.waste);
    if (Math.abs(w.difference) >= Math.max(1, waste.used * 0.005)) add("waste", w.difference > 0 ? "bad" : "good", 15, `Food wastage ${w.difference > 0 ? "rose" : "fell"} by ${say(Math.abs(w.difference))}.`, `${say(w.value)} against ${say(w.previous)} in ${against}${waste.used ? `, ${percent(waste.waste, waste.used)}% of the ingredients used` : ""}.`, link("operations", "inventory"));
  }
  const dearer = (prices?.tables.find((t) => t.id === "prices")?.rows ?? []).filter((r) => Math.abs(Number(r.change ?? 0)) >= 5).sort((a, b) => Number(b.spent) * Math.abs(Number(b.change)) - Number(a.spent) * Math.abs(Number(a.change))).slice(0, 3);
  for (const r of dearer) add(`price:${r.id}`, Number(r.change) > 0 ? "bad" : "good", Math.abs(Number(r.change)) / 2, `${r.name} got ${Math.round(Math.abs(Number(r.change)))}% ${Number(r.change) > 0 ? "dearer" : "cheaper"} to buy.`, `${say(Number(r.now))} per ${r.unit}, before ${say(Number(r.before))}.`, link("operations", "suppliers"));

  for (const t of targets) if (t.progress !== null) {
    const bad = ["BEHIND", "MISSED", "OVER"].includes(t.state);
    add(`target:${t.id}`, t.state === "REACHED" ? "good" : bad ? "bad" : "info", bad ? 20 : 6, t.lowerIsBetter ? `${t.name}: ${say(t.actual, t.unit)} of at most ${say(t.value, t.unit)}.` : `${t.name} is ${Math.round(t.progress * 10) / 10}% complete.`, t.lowerIsBetter ? `${t.daysLeft} days left.` : `${say(t.actual, t.unit)} of ${say(t.value, t.unit)}${t.remaining ? `, ${say(t.remaining, t.unit)} left` : ""}.`, hrefOf("overview", "targets"));
  }
  if (customers.identified >= 10 && customers.repeatRate !== null) add("repeat", "info", 4, `${Math.round(customers.repeatRate)}% of known customers had ordered more than once.`, `${customers.old + customers.fresh} known customers were served, ${customers.fresh} of them for the first time.`, link("customers", "customers"));
  for (const d of complaints?.recurring.slice(0, 2) ?? []) add(`complaint:${d.name}`, "bad", 18, `${d.name} was named in ${d.complaints} complaints.`, d.rate === null ? "The number of orders with this dish is not known." : `That is ${d.rate} per 100 orders with this dish.`, link("customers", "complaints"));
  if (alerts.alerts.length) add("alerts", "bad", 30, `${alerts.alerts.length} alert${alerts.alerts.length === 1 ? " is" : "s are"} waiting for a review.`, [...new Set(alerts.alerts.map((a) => RULES[a.rule].label))].slice(0, 3).join(", ") + ".", `${hrefOf("overview", "insights")}#alerts`);
  return list.sort((a, b) => b.weight - a.weight).slice(0, 20);
}
