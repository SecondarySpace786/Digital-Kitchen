import { METHODS, type Ask, SALES_CHANNELS, STAFF_ROLES } from "./ask";
import { branchesIn, branchFocus, branchRank, isBranchFocus, type Place } from "./branches";
import { detectLanguage, normalise, type Language } from "./language";
import { mendDateWords, periodsIn, samePeriod, type PeriodSpec } from "./periods";
import { topicOf } from "./topics";
import { meaningOf, type Meaning } from "./vocabulary";

type Found = Pick<Ask, "topic"> & Partial<Ask>;
type Rule = (m: Meaning, c: { period: boolean; method: boolean; named: boolean }) => Found | false;

const METHOD_WORDS: [RegExp, (typeof METHODS)[number]][] = [[/\bcash\b|\bnaqa?d\b|کیش|نقد/u, "CASH"], [/\bcards?\b/, "CARD"], [/jazzcash/, "JAZZCASH"], [/easypaisa/, "EASYPAISA"], [/banktransfer/, "BANK_TRANSFER"], [/applepay/, "APPLE_PAY"], [/googlepay/, "GOOGLE_PAY"], [/\bonline\b/, "ONLINE"]];

const roleIn = (m: Meaning): Ask["role"] => (m.has("waiter") ? STAFF_ROLES[0] : m.has("cook") ? STAFF_ROLES[1] : m.has("cashier") ? STAFF_ROLES[2] : m.has("manager") ? STAFF_ROLES[3] : m.has("rider") ? STAFF_ROLES[4] : undefined);
const channelIn = (m: Meaning): Ask["channel"] => (m.has("dinein") && m.any("takeaway", "delivery") ? undefined : m.has("dinein") ? SALES_CHANNELS[0] : m.has("takeaway") ? SALES_CHANNELS[1] : m.has("delivery") ? SALES_CHANNELS[2] : undefined);

const partOfDay = (text: string) => (/morning|subah|صبح/.test(text) ? "morning" : /afternoon|midday|dopahar|دوپہر/.test(text) ? "afternoon" : /evening|end[- ]of[- ]day|closing|shaam|raat|eod|شام|رات/.test(text) ? "evening" : undefined);

/** Read from top to bottom; the first rule that fits decides. Special subjects come before general ones. */
const RULES: Rule[] = [
  (m) => m.has("briefing") && { topic: "briefing", focus: partOfDay(m.text) },
  (m) => m.has("qr") && { topic: "links" },
  (m) => m.has("complaint") && (m.any("report", "category", "best", "compare", "chart") ? { topic: "complaintReport" } : { topic: "complaints" }),
  (m) => m.has("review") && { topic: "reviews" },
  (m) => /\bmenu engineering\b/.test(m.text) && { topic: "engineering" },
  (m) => /\b(order types?|by type|channels?)\b/.test(m.text) && { topic: "channels" },
  (m) => m.has("recommend") && { topic: "recommendations" },
  (m) => m.has("health") && { topic: "health" },
  (m) => m.has("target") && { topic: "targets" },
  (m) => m.has("forecast") && m.any("sale", "order", "forecast") && { topic: "forecast" },
  (m) => m.has("campaign") && { topic: "campaigns" },
  (m) => m.has("offer") && { topic: "offers" },
  (m) => m.has("loyalty") && !/\b\+?\d{9,}/.test(m.text) && { topic: "loyalty" },
  (m) => m.has("salary") && { topic: "payroll" },
  (m, c) => m.has("rider") && (m.any("performance", "best", "worst") || (c.period && !m.any("now", "free", "cash")) ? { topic: "riderReport" } : { topic: "riders", focus: m.any("cash", "owed") ? "cash" : m.has("free") ? "free" : undefined }),
  (m) => m.any("absent", "attendance") && { topic: "attendance", focus: m.has("absent") ? "missed" : undefined },
  (m) => m.has("late") && m.any("staff", "waiter", "cook", "cashier", "duty") && { topic: "attendance", focus: "late" },
  (m) => m.any("staff", "waiter", "cook", "cashier", "manager") && m.any("performance", "sale", "order", "best") && { topic: "staffWork", role: roleIn(m) },
  (m) => (m.has("duty") || (m.any("waiter", "cook", "cashier", "manager", "staff") && m.any("now", "free"))) && { topic: "onDuty", role: roleIn(m) },
  (m) => m.any("staff", "waiter", "cook", "cashier", "manager") && { topic: "team", role: roleIn(m) },
  (m, c) => m.has("delivery") && (m.any("zone", "performance", "report") ? { topic: "deliveryReport" } : m.any("sale", "profit", "payment") ? { topic: "channels", channel: "DELIVERY" }
    : m.has("late") ? { topic: "deliveries", late: true } : c.period && !m.any("now", "pending") ? { topic: "deliveryReport" } : { topic: "deliveries" }),
  (m) => /(?:^|\s)(my (work|tasks?|jobs?|duty)|(mera|meray|mere) kaam|kaam kya|میرا کام|میرے کام)(?=\s|$)/u.test(m.text) && { topic: "myWork" },
  (m) => m.any("booking", "waitlist") && !m.has("kitchen") && { topic: "bookings" },
  (m, c) => m.has("table") && !m.has("order") && (m.any("sale", "performance", "profit") || (c.period && !m.any("now", "free", "busy")) ? { topic: "tableReport" } : { topic: "tables", focus: m.has("free") ? "AVAILABLE" : m.has("busy") ? "OCCUPIED" : undefined }),
  (m, c) => m.any("kitchen", "station", "prep") && (m.any("prep", "late", "performance", "report") || c.period ? { topic: "kitchenReport" } : { topic: "kitchen" }),
  (m, c) => m.has("supplier") && (m.any("owed", "payment") ? { topic: "supplierBalances" } : m.any("worst", "compare") && c.named ? { topic: "cheapest" } : { topic: "purchases" }),
  (m) => /\bunpaid\b/.test(m.text) && { topic: "payments", focus: "unpaid" },
  (m) => m.has("owed") && !m.any("stock", "dish") && { topic: "outstanding", focus: m.has("payment") && !m.has("supplier") ? "receivable" : undefined },
  (m) => m.has("cashflow") && { topic: "cashflow" },
  (m) => m.has("expire") && { topic: "expiring" },
  (m) => m.has("waste") && { topic: "wastage" },
  (m, c) => m.has("buy") && (c.period ? { topic: "purchases" } : { topic: "reorder" }),
  (m) => m.has("servings") && !m.has("sale") && { topic: "servings" },
  (m, c) => /\b(sasta|sasti|cheap|cheapest|cheaper)\b|سستا/u.test(m.text) && c.named && { topic: "cheapest" },
  (m) => /\b(mehnga|mehngi|mehngay|dearer|price (increase|change|rise)s?)\b|مہنگ/u.test(m.text) && { topic: "priceChanges" },
  (m) => /\bfood cost\b/.test(m.text) && !/\bdish/.test(m.text) && { topic: "costs", focus: "food" },
  (m, c) => m.has("left") && !m.has("owed") && c.named && { topic: "ingredient" },
  (m) => m.has("menu") && m.any("free", "out", "howmany") && { topic: "availability" },
  (m) => m.has("dish") && !m.has("stock") && (m.has("out") || (m.has("free") && !m.has("sale"))) && { topic: "availability", focus: m.has("out") ? "out" : undefined },
  (m) => (m.has("out") || (m.has("stock") && m.has("low")) || /\blow\b/.test(m.text)) && !m.any("profit", "sale", "dish", "order") && { topic: "lowStock" },
  (m) => m.has("stock") && m.has("value") && { topic: "stockValue" },
  (m, c) => m.has("stock") && !m.any("sale", "profit", "best") && (c.named ? { topic: "ingredient" } : m.any("report", "performance") || c.period ? { topic: "stockValue" } : { topic: "lowStock" }),
  (m) => m.has("combo") && { topic: "combos" },
  (m) => m.has("recipe") && { topic: "recipes" },
  (m) => m.has("cost") && m.has("dish") && !m.any("profit", "sale") && !/food cost/.test(m.text) && { topic: "recipes" },
  (m) => m.has("category") && { topic: "categories" },
  (m) => m.has("customer") && !m.any("order", "payment") && (m.any("best") ? { topic: "bestCustomers", rank: "top" } : /retention/.test(m.text) ? { topic: "retention" } : m.any("fresh", "returning", "howmany", "report") ? { topic: "customers", focus: m.has("fresh") ? "new" : m.has("returning") ? "returning" : undefined } : undefined) || false,
  (m) => m.has("peak") && { topic: "peak" },
  (m) => m.any("dish", "menu") && m.any("profit", "loss") && (/\b(mashhoor|popular)\b/.test(m.text) ? { topic: "engineering" } : { topic: "dishProfit", rank: m.any("low", "worst", "loss") ? "bottom" : "top" }),
  (m) => m.has("dish") && !m.any("order", "payment") && { topic: "dishes", rank: m.has("worst") && !m.has("best") ? "bottom" : "top" },
  (m) => m.has("best") && m.any("sale") && /\b(bestsell|best sell|top sell|dish|sellers?)/.test(m.text) && { topic: "dishes", rank: "top" },
  (m) => /\bsellers?\b/.test(m.text) && { topic: "dishes", rank: m.has("worst") ? "bottom" : "top" },
  (m) => m.any("profit", "loss") && !m.any("sale") && { topic: "profit", focus: m.has("gross") ? "gross" : /\bnet\b/.test(m.text) ? "netProfit" : /margin/.test(m.text) ? "grossMargin" : undefined },
  (m) => m.has("expense") && !(m.has("cost") && m.has("dish")) && { topic: "expenses" },
  (m) => m.has("cost") && { topic: "costs", focus: /food cost/.test(m.text) ? "food" : undefined },
  (m) => m.any("tax", "tip", "service") && { topic: "takings", focus: m.has("tip") ? "tips" : m.has("service") ? "service" : "tax" },
  (m) => /\bz-report\b/.test(m.text) && { topic: "zreport" },
  (m) => m.has("cancel") && { topic: "cancellations" },
  (m) => m.has("refund") && { topic: "sales", focus: "refund" },
  (m) => m.has("discount") && { topic: "sales", focus: "discount" },
  (m) => m.has("average") && { topic: "sales", focus: "average" },
  (m, c) => (c.method || m.any("payment", "online")) && { topic: "payments" },
  (m, c) => m.has("order") && (m.any("pending", "ready", "now", "late") ? { topic: "liveOrders" } : m.any("dinein", "takeaway") ? { topic: "channels", channel: channelIn(m), focus: "orders" } : c.period || m.any("howmany", "compare") ? { topic: "orders" } : { topic: "liveOrders" }),
  (m) => m.any("dinein", "takeaway") && { topic: "channels", channel: channelIn(m) },
  (m) => m.any("sale", "gross") && { topic: "sales", focus: m.has("gross") ? "gross" : undefined },
  (m) => m.has("alert") && { topic: "recommendations" },
  (m) => m.has("report") && { topic: "overview" },
  (m) => m.has("timing") && { topic: "hours" },
  (m) => m.has("pending") && { topic: "liveOrders" },
  (m) => m.has("help") && { topic: "help" },
];

const GREETING = /^(hi|hello|hey|salam|salaam|aoa|assalam[ -]?o?[ -]?ala?ikum|as-?salam.*|السلام علیکم|سلام|help|madad|what can you do|aap kya kar sakte hain?)[ .!?]*$/u;
const PAGE = /^(?:please )?(?:open|go to|take me to|khol(?:o|ein|en|na)?|le jao)\s+(?:the )?(.{2,40}?)(?: page| screen)?$|^(.{2,40}?)(?: page| screen| ka page)?\s+(?:kholo|kholein|khol do|kholen|کھولیں|کھولو)$/u;
const ORDER_CODE = /(?:^|\s|#)((?:ord|pos|del|free|sim|cmp)-[a-z0-9-]{3,})/;
const TABLE_CODE = /(?:^|\s)((?:t|vip)[- ]?\d{1,3})(?=\s|$)|(?:^|\s)(?:table|mez|میز|ٹیبل)\s+(?:no\.? |number )?(\d{1,3}|[a-z]-?\d{1,3})(?=\s|$)/u;
const CONTACT = /([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})|(?<![a-z\d])(\+?\d[\d\s-]{8,14}\d)(?![a-z\d])/;
const LEADS_ON = /^(and|also|what about|how about|aur|or|phir|then|to|اور|now)(?=\s)/u;
const LIMIT = /(?:^|\s)(?:top|best|bottom|worst|first|sirf|only)\s+(\d{1,2})(?=\s|$)|(?:^|\s)(\d{1,2})\s+(?:best|top|worst|dishes|items|dish)/;

/** Words without a meaning of their own that are no names either. */
const NOT_A_NAME = /^(z-report|breakeven|jazzcash|easypaisa|banktransfer|applepay|googlepay|cards?|both|dono|donon|ek|chart|vs|دونوں|net|food|specific|details?|complete|poora|puri|full|form|mein|waise|kindly|restaurant|business|karobar|status|info|information|data|same|again|dobara|separately|ny|ne|yeh|ye|food|cost)$/u;

const EARLIER: Partial<Record<PeriodSpec["key"], PeriodSpec["key"]>> = { yesterday: "today", last_week: "this_week", last_month: "this_month", last_year: "this_year" };
const ORDERED: PeriodSpec["key"][] = ["last_year", "this_year", "last_6_months", "last_3_months", "last_month", "this_month", "last_week", "this_week", "yesterday", "today"];
/** Which of two periods is the newer one: "yesterday against today" is about today. */
const newer = (a: PeriodSpec, b: PeriodSpec) => (a.key === "custom" && b.key === "custom" ? a.to! > b.to! : ORDERED.indexOf(a.key) >= ORDERED.indexOf(b.key));

export interface Context { previous?: Ask | null; now: Date; timeZone: string; language?: Language; /** The branches the person may ask about, when there is more than one. */ places?: readonly Place[] }

/** Turns a question into an Ask by fixed rules, or returns null when it is not clear enough. Needs no network and no AI. */
export function understand(question: string, { previous, now, timeZone, language, places = [] }: Context): Ask | null {
  const text = mendDateWords(normalise(question));
  const meaning = meaningOf(text);
  const spoken = language ?? detectLanguage(question);
  const ask = (found: Found): Ask => ({ language: spoken, ...found });
  if (!text) return null;
  if (GREETING.test(text)) return ask({ topic: "help" });

  const code = ORDER_CODE.exec(text);
  if (code) return ask({ topic: code[1].startsWith("cmp") ? "complaints" : "order", subject: code[1].toUpperCase() });
  const page = PAGE.exec(text);
  if (page) return ask({ topic: "page", subject: (page[1] ?? page[2]).trim() });
  const about = aboutBranches(text, { previous, now, timeZone, places });
  if (about) return ask(about);
  const contact = CONTACT.exec(text);
  const { periods, tomorrow } = periodsIn(meaning.text, now, timeZone);
  if (contact && !periods.length) return ask({ topic: "lookup", subject: (contact[1] ?? contact[2]).trim() });
  const table = TABLE_CODE.exec(meaning.text);
  if (table && !meaning.any("booking")) return ask({ topic: meaning.has("qr") ? "links" : "tables", subject: (table[1] ?? table[2]).toUpperCase().replace(/\s+/g, "-") });

  const methods = METHOD_WORDS.filter(([pattern]) => pattern.test(meaning.text)).map(([, method]) => method);
  const comparing = meaning.has("compare");
  // "Kal" is both yesterday and tomorrow. Bookings are asked about in advance unless the verb says otherwise.
  const ahead = tomorrow || (meaning.any("booking") && /(?:^|\s)(kal|کل)(?=\s|$)/u.test(text) && !/(?:^|\s)(thi|tha|thy|thay|hui|huay|aye|aaye|تھی|تھے|ہوئی|آئے)(?=\s|$)/u.test(text));
  const period = periods.length === 2 && newer(periods[1], periods[0]) ? periods[1] : periods[0];
  const other = periods.length === 2 ? (period === periods[0] ? periods[1] : periods[0]) : undefined;
  const view = meaning.has("chart") ? "chart" as const : meaning.has("list") ? "table" as const : undefined;
  const limit = LIMIT.exec(text);
  const names = meaning.unknown.filter((w) => !NOT_A_NAME.test(w));
  const named = names.length > 0;

  const found = RULES.reduce<Found | false>((hit, rule) => hit || rule(meaning, { period: periods.length > 0, method: methods.length > 0, named }), false);
  const extras: Partial<Ask> = { ...(methods.length && { methods }), ...(view && { view }), ...(limit && { limit: Math.min(50, Number(limit[1] ?? limit[2])) }), ...(ahead && { tomorrow: true }) };

  if (!found) {
    // "What about yesterday?", "compare both", "show this in a chart": the topic is the one just talked about.
    if (previous && (period || comparing || view || methods.length || limit) && names.length <= 2) return followUp(previous, { period, other, comparing }, { ...extras, language: spoken });
    if (meaning.has("customer") && named) return ask({ topic: "lookup", subject: names.join(" ").slice(0, 80) });
    if (comparing && period) return ask({ topic: "sales", ...comparison(period, other) });
    if (period && !named) return ask({ topic: "overview", period });
    return null;
  }
  const topic = topicOf(found.topic);
  const clean = Object.fromEntries(Object.entries(found).filter(([, v]) => v !== undefined)) as Found;
  const result = ask({ ...clean, ...extras, ...(named && { subject: names.join(" ").slice(0, 80) }) });
  if (!topic.period) return { ...result, ...(period && !ahead && { period }) };
  const kept = !period && previous?.period && (LEADS_ON.test(text) || previous.topic === found.topic) ? previous.period : undefined;
  const chosen = comparing ? comparison(period ?? kept ?? { key: topic.period }, other) : { period: period ?? kept ?? { key: topic.period }, ...(other && { versus: other }) };
  const prior = previous?.period && !samePeriod(previous.period, chosen.period) && previous.topic === found.topic ? previous.period : undefined;
  return { ...result, ...chosen, ...(prior && { prior }) };
}

/** A question about other branches or all of them. "And Lahore?" keeps the figure and the days of the question before. */
function aboutBranches(text: string, { previous, now, timeZone, places }: Required<Pick<Context, "now" | "timeZone" | "places">> & Pick<Context, "previous">): Found | null {
  const before = previous?.topic === "branches" ? previous : undefined;
  const found = branchesIn(text, places, !!before && LEADS_ON.test(text));
  if (!found) return null;
  const meaning = meaningOf(found.rest);
  const { periods } = periodsIn(meaning.text, now, timeZone);
  const names = meaning.unknown.filter((w) => !NOT_A_NAME.test(w) && !/^(generate\w*|made|make|suggest|between|across|running|short|transfers?|increas\w*|rising|performs?|performing|has|together|each|every|har|tamam|saari|sari|online|offline|time|labou?r|sync\w*|connected|network|hub)$/.test(w));
  const own = meaning.count || !before ? branchFocus(meaning, names.length > 0) : undefined;
  const focus = own ?? (isBranchFocus(before?.focus) && !meaning.count ? before.focus : undefined);
  const period = (periods.length === 2 && newer(periods[1], periods[0]) ? periods[1] : periods[0]) ?? before?.period;
  const rank = branchRank(text, focus);
  const ids = found.ids.length ? found.ids : before && LEADS_ON.test(text) ? before.branchIds : undefined;
  return { topic: "branches", ...(focus && { focus }), ...(period && { period }), ...(rank && { rank }), ...(ids?.length && { branchIds: ids }), ...(names.length && { subject: names.join(" ").slice(0, 80) }), ...(meaning.has("chart") ? { view: "chart" } : meaning.has("list") ? { view: "table" } : {}) };
}

/** "Compare with yesterday" puts today beside yesterday. */
function comparison(period: PeriodSpec, other?: PeriodSpec): Pick<Ask, "period" | "versus"> {
  if (other) return { period, versus: other };
  const now = EARLIER[period.key];
  return now ? { period: { key: now }, versus: period } : { period };
}

function followUp(previous: Ask, said: { period?: PeriodSpec; other?: PeriodSpec; comparing: boolean }, extras: Partial<Ask>): Ask {
  const { period, other, comparing } = said;
  const base: Ask = { ...previous, ...extras };
  if (comparing) {
    if (period && previous.period && !other && !samePeriod(period, previous.period)) return { ...base, period: previous.period, versus: period };
    if (period) return { ...base, ...comparison(period, other) };
    return previous.prior && previous.period
      ? { ...base, prior: undefined, ...(newer(previous.period, previous.prior) ? { period: previous.period, versus: previous.prior } : { period: previous.prior, versus: previous.period }) }
      : base;
  }
  if (!period) return base;
  const next: Ask = { ...base, period };
  delete next.versus;
  delete next.prior;
  if (other) next.versus = other;
  if (previous.period && !samePeriod(previous.period, period)) next.prior = previous.period;
  return next;
}
