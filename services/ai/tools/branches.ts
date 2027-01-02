import "server-only";
import type { AnswerPart, Item, Tone } from "@/lib/ai/answer";
import type { Ask } from "@/lib/ai/ask";
import { isBranchFocus, type BranchFocus, type BranchView } from "@/lib/ai/branches";
import { figure, label, pick, SAY } from "@/lib/ai/phrases";
import { periodName, periodQuery, type PeriodSpec } from "@/lib/ai/periods";
import { show, type Notice, type Row, type Sheet, type Table } from "@/lib/analytics/sheet";
import { formatQuantity } from "@/lib/inventory/units";
import { HEALTH } from "@/lib/organization/health";
import { measure, type MeasureKey } from "@/lib/organization/measures";
import type { OrgPermission } from "@/lib/organization/roles";
import type { OrgActor, OrgBranch } from "@/services/organization/context";
import { chosenBranches } from "@/services/organization/figures.service";
import { branchHealth } from "@/services/organization/health.service";
import { openSheet } from "@/services/organization/sheets.service";
import { readStock } from "@/services/organization/stock.service";
import { basisOf, tell, type Asking } from "../context";
import { named } from "./sheet";

const HOME = "/dashboard/organization";
const LISTED = 15;
interface Query { asking: Asking; actor: OrgActor; ask: Ask; branches: OrgBranch[] }

const RIGHTS: Record<BranchView, OrgPermission> = { dishes: "org.revenue", complaints: "org.customers", costs: "org.profit", stock: "org.stock", transfers: "org.stock", health: "org.health" };
const isView = (focus: BranchFocus): focus is BranchView => Object.hasOwn(RIGHTS, focus);
const rightFor = (focus: BranchFocus): OrgPermission => (isView(focus) ? RIGHTS[focus] : measure(focus).profit ? "org.profit" : "org.revenue");

const chosen = (actor: OrgActor, ask: Ask, right: OrgPermission) => chosenBranches(actor.where(right), new URLSearchParams(ask.branchIds?.length ? { branches: ask.branchIds.join(",") } : {}));

/** Which branches an answer covers, always said beside the figures. */
function basis({ asking, actor, ask, branches }: Query, more = {}) {
  const all = !ask.branchIds?.length && branches.length === actor.branches.length;
  const scope = all ? tell(asking)("all branches", "tamam branches", "تمام برانچیں") : branches.length > 5 ? `${branches.length} branches` : branches.map((b) => b.name).join(", ");
  return basisOf(asking, { timezone: actor.organization.timezone, currency: actor.organization.currency, filters: [scope], ...more });
}

/** A branch that has not been heard from may hold sales that are not in the cloud yet. */
async function silent({ asking, actor, branches }: Query): Promise<Notice[]> {
  const sellers = branches.filter((b) => b.kind !== "WAREHOUSE" && b.status === "ACTIVE");
  const late = (await branchHealth(sellers, actor.organization.settings.health, asking.now)).filter((h) => h.stale || h.state === "PENDING");
  if (!late.length) return [];
  const names = late.slice(0, 5).map((h) => `${h.name} (${h.why.replace(/\.$/, "")})`).join("; ") + (late.length > 5 ? ` +${late.length - 5}` : "");
  return [{ tone: "warning", text: tell(asking)(`These branches are not in contact right now, so their latest sales may be missing: ${names}.`, `In branches se abhi rabta nahi, is liye un ki taza sales shamil na hon: ${names}.`, `ان برانچوں سے ابھی رابطہ نہیں، اس لیے ان کی تازہ فروخت شامل نہ ہو: ${names}۔`) }];
}

async function fromSheet(query: Query, tab: string, extra: Record<string, string> = {}) {
  const { asking, actor, ask } = query;
  const spec: PeriodSpec = ask.period ?? { key: "this_month" };
  const params = new URLSearchParams({ ...periodQuery(spec), ...extra, ...(ask.branchIds?.length && { branches: ask.branchIds.join(",") }) });
  const view = await openSheet(actor, "comparison", tab, params);
  const name = periodName(spec, asking.language, view.period.to);
  const notices = [...view.sheet.notices.filter((n) => n.tone === "warning").slice(0, 3), ...(view.period.running ? await silent(query) : [])];
  return { view, name, base: { source: { label: `${view.group} › ${view.title}`, href: `${HOME}/comparison?${new URLSearchParams({ tab, ...Object.fromEntries(params) })}` }, basis: basis(query, { period: name, from: view.period.from, to: view.period.to, running: view.period.running }), notices } };
}

const tableOf = (sheet: Sheet, id: string) => sheet.tables.find((t) => t.id === id);
const few = (table: Table, rows: Row[], limit = LISTED): Table => ({ ...table, rows: rows.slice(0, limit), drill: undefined, note: undefined });
const value = (row: Row, key: string) => (typeof row[key] === "number" ? (row[key] as number) : null);

/** One figure of every branch. The ranking page works it out; this only says it. */
async function ranked(query: Query, focus: MeasureKey): Promise<AnswerPart> {
  const { asking, ask, actor } = query;
  const { language } = asking;
  const say = tell(asking);
  const { view, name, base } = await fromSheet(query, "ranking", { metric: focus });
  const spec = measure(focus), table = tableOf(view.sheet, "ranking")!;
  const title = label(spec.label, language);
  const money = (v: number | null) => show(v, spec.unit, actor.organization.currency);
  const known = table.rows.filter((r) => value(r, "value") !== null).sort((a, b) => Number(b.value) - Number(a.value));
  if (!known.length) return { ...base, text: SAY.noData(language, title) };
  const ends = ask.rank === "bottom" ? [known.at(-1)!, known[0]] : [known[0], known.at(-1)!];
  const order = ask.rank === "bottom" ? known.toReversed() : ask.rank === "top" ? known : table.rows;
  const total = value(table.total as Row, "value");
  const said = (r: Row) => `${r.name} ${money(value(r, "value"))}`;
  let text: string;
  if (known.length === 1) text = figure(language, title, name, said(known[0]));
  else if (ask.rank) text = figure(language, title, name, ask.rank === "top" ? say(`the highest is ${said(ends[0])}`, `sab se zyada ${said(ends[0])}`, `سب سے زیادہ ${said(ends[0])}`) : say(`the lowest is ${said(ends[0])}`, `sab se kam ${said(ends[0])}`, `سب سے کم ${said(ends[0])}`));
  else if (ask.branchIds?.length && known.length <= 3) text = figure(language, title, name, known.map(said).join(", "));
  else text = figure(language, title, name, `${say("together", "sab mila kar", "سب ملا کر")} ${money(total)}. ${say("Highest", "Sab se zyada", "سب سے زیادہ")} ${said(known[0])}, ${say("lowest", "sab se kam", "سب سے کم")} ${said(known.at(-1)!)}`);
  const unknown = table.rows.length - known.length;
  const chart = view.sheet.charts.find((c) => c.id === "ranking");
  return {
    ...base, text,
    cards: [{ key: focus, label: title, unit: spec.unit, value: total, help: spec.help, lowerIsBetter: spec.lowerIsBetter }],
    charts: ask.view !== "table" && chart && known.length > 1 ? [{ ...chart, title, drill: undefined, rows: [...chart.rows].sort((a, b) => order.findIndex((r) => r.id === a.at) - order.findIndex((r) => r.id === b.at)) }] : undefined,
    table: { ...few(table, order, ask.limit ?? LISTED), title, total: table.total },
    notices: [...(unknown ? [{ tone: "info" as const, text: say(`${unknown} of the branches ${unknown === 1 ? "has" : "have"} no figure for this yet.`, `${unknown} branches ka abhi yeh figure nahi.`, `${unknown} برانچوں کا ابھی یہ عدد نہیں۔`) }] : []), ...base.notices],
    suggestions: [say("What about yesterday?", "Aur kal?", "اور کل؟"), say("Which branch has the most complaints?", "Kis branch ki sab se zyada shikayat hain?", "کس برانچ کی سب سے زیادہ شکایات ہیں؟")],
  };
}

async function dishes(query: Query): Promise<AnswerPart> {
  const { asking: { language }, asking, ask } = query;
  const { view, name, base } = await fromSheet(query, "dishes");
  const table = tableOf(view.sheet, "compare")!;
  const own = ask.subject ? named(table.rows, ask.subject, (r) => String(r.name)) : [];
  const missed: Notice[] = ask.subject && !own.length ? [{ tone: "info", text: tell(asking)(`No branch or sold dish matches "${ask.subject}", so this covers all dishes.`, `"${ask.subject}" naam ki koi branch ya dish nahi mili, is liye yeh tamam dishes hain.`, `"${ask.subject}" نام کی کوئی برانچ یا ڈش نہیں ملی، اس لیے یہ تمام ڈشز ہیں۔`) }] : [];
  const rows = own.length ? own : ask.rank === "bottom" ? table.rows.toReversed() : table.rows;
  if (!rows.length) return { ...base, text: SAY.noData(language, label("Dish", language)) };
  const first = rows[0];
  const best = table.columns.filter((c) => !["name", "total", "revenue"].includes(c.key)).sort((a, b) => Number(first[b.key] ?? 0) - Number(first[a.key] ?? 0))[0];
  return { ...base, notices: [...missed, ...base.notices], table: few(table, rows, ask.limit ?? 10), text: figure(language, String(first.name), name, tell(asking)(`${first.total} sold in all. Most in ${best.label}, ${first[best.key]}`, `kul ${first.total} biki. Sab se zyada ${best.label} mein, ${first[best.key]}`, `کل ${first.total} فروخت۔ سب سے زیادہ ${best.label} میں، ${first[best.key]}`)) };
}

async function complaints(query: Query): Promise<AnswerPart> {
  const { asking, ask } = query;
  const { view, name, base } = await fromSheet(query, "complaints");
  const table = tableOf(view.sheet, "branches");
  if (!table) return { ...base, text: view.sheet.notices[0]?.text ?? SAY.noData(asking.language, label("Complaints", asking.language)) };
  const rows = [...table.rows].sort((a, b) => (Number(b.complaints) - Number(a.complaints)) * (ask.rank === "bottom" ? -1 : 1));
  const total = view.sheet.cards.find((c) => c.key === "complaints")?.value ?? 0;
  const rate = rows[0]?.rate === null ? "" : ` (${show(value(rows[0], "rate"), "PERCENT", "")})`;
  return { ...base, table: few(table, rows), text: figure(asking.language, label("Complaints", asking.language), name, rows.length > 1 && total ? tell(asking)(`${total} in all. ${ask.rank === "bottom" ? "Fewest" : "Most"} in ${rows[0].name}, ${rows[0].complaints}${rate}`, `kul ${total}. ${ask.rank === "bottom" ? "Sab se kam" : "Sab se zyada"} ${rows[0].name} mein, ${rows[0].complaints}${rate}`, `کل ${total}۔ ${ask.rank === "bottom" ? "سب سے کم" : "سب سے زیادہ"} ${rows[0].name} میں، ${rows[0].complaints}${rate}`) : String(total)) };
}

async function rising(query: Query): Promise<AnswerPart> {
  const { asking } = query;
  const { view, name, base } = await fromSheet(query, "costs");
  const table = tableOf(view.sheet, "unusual")!;
  const names = [...new Set(table.rows.map((r) => String(r.branch)))];
  return { ...base, table: table.rows.length ? few(table, table.rows) : undefined, text: names.length
    ? tell(asking)(`Costs rose clearly ${name} in ${names.length} ${names.length === 1 ? "branch" : "branches"}: ${names.slice(0, 5).join(", ")}.`, `${name} ${names.length} branches mein kharche wazeh barhay: ${names.slice(0, 5).join(", ")}.`, `${name} ${names.length} برانچوں میں اخراجات واضح بڑھے: ${names.slice(0, 5).join("، ")}۔`)
    : tell(asking)(`No cost rose unusually ${name}.`, `${name} koi kharcha ghair mamooli nahi barha.`, `${name} کوئی خرچ غیر معمولی نہیں بڑھا۔`) };
}

async function stock(query: Query): Promise<AnswerPart> {
  const { asking, actor, ask, branches } = query;
  const say = tell(asking);
  const ids = new Set(branches.map((b) => b.id));
  const { rows } = await readStock(actor);
  const base = { source: { label: "Central Warehouse", href: `${HOME}/warehouse` }, basis: basis(query) };
  const own = ask.subject ? named(rows, ask.subject, (r) => r.name) : [];
  if (ask.subject && !own.length) return { ...base, text: say(`No branch has an ingredient called "${ask.subject}".`, `Kisi branch mein "${ask.subject}" naam ka ingredient nahi.`, `کسی برانچ میں "${ask.subject}" نام کا جزو نہیں۔`) };
  const places = (own.length ? own : rows).flatMap((r) => r.places.filter((p) => ids.has(p.branchId)).map((p) => ({ ...p, name: r.name, unit: r.unit })));
  const short = places.filter((p) => p.state === "LOW" || p.state === "OUT");
  const listed = (own.length && !short.length ? places : short).sort((a, b) => Number(b.state === "OUT") - Number(a.state === "OUT"));
  const where = [...new Set(short.map((p) => p.branch))];
  const subject = own.length === 1 ? own[0].name : say("Stock", "Stock", "اسٹاک");
  return {
    ...base,
    text: short.length ? say(`${subject} is low or finished in ${where.slice(0, 5).join(", ")}.`, `${subject} in branches mein kam ya khatam hai: ${where.slice(0, 5).join(", ")}.`, `${subject} ان برانچوں میں کم یا ختم ہے: ${where.slice(0, 5).join("، ")}۔`) : places.length ? say(`${subject} is not low in any of these branches.`, `${subject} kisi branch mein kam nahi.`, `${subject} کسی برانچ میں کم نہیں۔`) : say("No ingredients are recorded yet in these branches.", "In branches mein abhi koi ingredient darj nahi.", "ان برانچوں میں ابھی کوئی جزو درج نہیں۔"),
    items: listed.slice(0, LISTED).map((p): Item => ({ id: `${p.branchId}:${p.name}`, title: `${p.branch}: ${p.name}`, subtitle: say(`${formatQuantity(p.onHand, p.unit)} on hand`, `${formatQuantity(p.onHand, p.unit)} maujood`, `${formatQuantity(p.onHand, p.unit)} موجود`), badge: p.state === "OUT" ? label("Out of stock", asking.language) : p.state === "LOW" ? label("Low stock", asking.language) : undefined, tone: p.state === "OUT" ? "bad" : p.state === "LOW" ? "warning" : "plain" })),
    suggestions: [say("Suggest stock transfers between branches", "Branches ke darmiyan stock transfer suggest karo", "برانچوں کے درمیان اسٹاک ٹرانسفر تجویز کرو")],
  };
}

/** Only points out what could move. A person sends the request on the transfer page, where the usual approval follows. */
async function transfers(query: Query): Promise<AnswerPart> {
  const { asking, actor, ask, branches } = query;
  const say = tell(asking);
  const ids = new Set(branches.map((b) => b.id));
  const { suggestions } = await readStock(actor);
  const rows = suggestions.filter((s) => !ask.branchIds?.length || ids.has(s.fromId) || ids.has(s.toId));
  return {
    source: { label: "Stock Transfers", href: `${HOME}/transfers` }, basis: basis(query),
    text: rows.length ? say(`${rows.length} ${rows.length === 1 ? "transfer" : "transfers"} could fill a shortage from stock that another branch can spare.`, `${rows.length} transfers se kami doosri branch ke zaid stock se poori ho sakti hai.`, `${rows.length} ٹرانسفر سے کمی دوسری برانچ کے زائد اسٹاک سے پوری ہو سکتی ہے۔`) : say("No branch has a shortage that another branch can fill.", "Koi aisi kami nahi jo doosri branch poori kar sake.", "کوئی ایسی کمی نہیں جو دوسری برانچ پوری کر سکے۔"),
    items: rows.slice(0, LISTED).map((s, i): Item => ({ id: `${i}`, title: `${s.text}: ${s.from} → ${s.to}`, subtitle: s.why, href: `${HOME}/transfers` })),
    notices: rows.length ? [{ tone: "info", text: say("Nothing has been moved. Open Stock Transfers to send a request; it is approved there as usual.", "Kuch bhi muntaqil nahi hua. Request bhejne ke liye Stock Transfers kholein; manzoori wahin hogi.", "کچھ بھی منتقل نہیں ہوا۔ درخواست بھیجنے کے لیے اسٹاک ٹرانسفرز کھولیں؛ منظوری وہیں ہوگی۔") }] : undefined,
  };
}

const TONES: Record<string, Tone> = { good: "good", info: "plain", wait: "warning", bad: "bad", plain: "plain" };

async function health(query: Query): Promise<AnswerPart> {
  const { asking, actor, branches } = query;
  const say = tell(asking);
  const rows = await branchHealth(branches, actor.organization.settings.health, asking.now);
  const fine = rows.filter((r) => r.state === "ONLINE" || r.state === "LOCAL").length;
  return {
    source: { label: "Branch Health", href: `${HOME}/health` }, basis: basis(query),
    text: say(`${fine} of ${rows.length} branches are in contact.`, `${rows.length} mein se ${fine} branches rabte mein hain.`, `${rows.length} میں سے ${fine} برانچیں رابطے میں ہیں۔`),
    items: rows.slice(0, 30).map((r): Item => ({ id: r.id, title: r.name, subtitle: r.why, badge: HEALTH[r.state].label, tone: TONES[HEALTH[r.state].tone] })),
  };
}

const VIEWS: Record<BranchView, (query: Query) => Promise<AnswerPart>> = { dishes, complaints, costs: rising, stock, transfers, health };

/** Questions about other branches. What the person may see is decided here, for each branch, before anything is read. */
export async function branches(asking: Asking, ask: Ask): Promise<AnswerPart> {
  const { organization: actor, language } = asking;
  if (!actor) return { text: pick(language, "You work with one branch, so there is nothing to compare.", "Aap ek hi branch ke saath kaam karte hain, is liye muqabla nahi ho sakta.", "آپ ایک ہی برانچ کے ساتھ کام کرتے ہیں، اس لیے موازنہ نہیں ہو سکتا۔"), origin: "app" };
  if (!isBranchFocus(ask.focus)) return {
    origin: "app", text: pick(language, "I can compare branches by sales, profit, costs, orders, dishes, stock, kitchen time, delivery, complaints, ratings and contact. For anything else, switch to that branch first.", "Main branches ka sales, munafa, kharche, orders, dishes, stock, kitchen, delivery, shikayat, rating aur rabte se muqabla kar sakta hoon. Baqi ke liye pehle us branch par jayein.", "میں برانچوں کا فروخت، منافع، اخراجات، آرڈرز، ڈشز، اسٹاک، کچن، ڈیلیوری، شکایات، ریٹنگ اور رابطے سے موازنہ کر سکتا ہوں۔ باقی کے لیے پہلے اس برانچ پر جائیں۔"),
    suggestions: [pick(language, "Compare all branches this month", "Is mahine tamam branches ka muqabla karo", "اس مہینے تمام برانچوں کا موازنہ کرو")],
  };
  const { focus } = ask;
  const branches = chosen(actor, ask, rightFor(focus));
  const title = isView(focus) ? pick(language, "this for these branches", "in branches ke liye yeh", "ان برانچوں کے لیے یہ") : label(measure(focus).label, language);
  if (!branches.length) return { text: SAY.noRight(language, title), origin: "app" };
  const query: Query = { asking, actor, ask, branches };
  return isView(focus) ? VIEWS[focus](query) : ranked(query, focus);
}
