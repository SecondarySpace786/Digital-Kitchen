import "server-only";
import type { AnswerPart, Frame, Item } from "@/lib/ai/answer";
import type { Ask } from "@/lib/ai/ask";
import { changeText, figure, label, pick, SAY } from "@/lib/ai/phrases";
import { dayName, periodName, periodQuery, type PeriodSpec } from "@/lib/ai/periods";
import { topicOf, type SheetPart } from "@/lib/ai/topics";
import { CHANNELS } from "@/lib/analytics/channels";
import { growth } from "@/lib/analytics/growth";
import { hrefOf } from "@/lib/analytics/pages";
import { col, share, type Card, type Chart, type Notice, type Row, type Sheet, type Table, type Unit } from "@/lib/analytics/sheet";
import { percent, sumMoney } from "@/lib/finance/money";
import { addDays, resolvePeriod } from "@/lib/finance/period";
import { openTab, type OpenTab } from "@/services/analytics/sheets.service";
import { amount, basisOf, type Asking } from "../context";

const FEW = 5;
type Query = Record<string, string>;
const read = ({ actor, now }: Asking, part: SheetPart, query: Query) => openTab(actor, part.page, part.tab, new URLSearchParams(query), now);

/** Keeps the lines a person asked for: one method, one channel, one dish. */
function narrowed(ask: Ask, table: Table): { rows: Row[]; filters: string[] } {
  let rows = table.rows;
  const filters: string[] = [];
  if (table.id === "methods-table" && ask.methods?.length) {
    const online = ask.methods.includes("ONLINE");
    rows = rows.filter((r) => ask.methods!.includes(r.id as never) || (online && r.id !== "CASH"));
    filters.push(ask.methods.map((m) => m.replaceAll("_", " ").toLowerCase()).join(", "));
  }
  if (table.id === "channels" && ask.channel) { rows = rows.filter((r) => r.id === ask.channel); filters.push(CHANNELS[ask.channel]); }
  return { rows, filters };
}

const number = (value: unknown) => (typeof value === "number" ? value : null);

function tableFor(asking: Asking, ask: Ask, part: SheetPart, sheet: Sheet): { table?: Table; filters: string[] } {
  const source = part.table && sheet.tables.find((t) => t.id === part.table!.id);
  if (!source) return { filters: [] };
  const { columns, sort } = part.table!;
  const own = narrowed(ask, source);
  const lowest = ask.rank === "bottom";
  // Lines without the figure are left out of a ranking, because "unknown" is neither best nor worst.
  const rows = sort ? own.rows.filter((r) => number(r[sort]) !== null && (lowest || ask.topic !== "dishes" || Number(r[sort]) > 0)).sort((a, b) => (Number(b[sort]) - Number(a[sort])) * (lowest ? -1 : 1)) : own.rows;
  const limit = ask.limit ?? (sort ? FEW : 12);
  const shown = source.columns.filter((c) => columns.includes(c.key)).map((c) => ({ ...c, label: label(c.label, asking.language) }));
  const rest = rows.length - limit;
  return {
    filters: own.filters,
    table: { ...source, title: ask.rank || part.table!.id === "expenses" ? topicOf(ask.topic).name[asking.language] : label(source.title, asking.language), columns: shown, rows: rows.slice(0, limit), total: undefined, drill: undefined, note: rest > 0 ? pick(asking.language, `${rest} more in the report.`, `Report mein ${rest} aur hain.`, `رپورٹ میں ${rest} اور ہیں۔`) : undefined },
  };
}

const notices = (sheet: Sheet): Notice[] => sheet.notices.filter((n) => n.tone === "warning").slice(0, 4);
const translated = (asking: Asking, card: Card): Card => ({ ...card, label: label(card.label, asking.language), drill: undefined, href: undefined, spark: undefined });
const chartOf = (sheet: Sheet, id?: string): Chart | undefined => { const c = sheet.charts.find((x) => x.id === id); return c?.rows.length ? { ...c, drill: undefined } : undefined; };

/** One day makes a poor trend, so its hours are drawn instead. */
function chartFor(ask: Ask, part: SheetPart, view: OpenTab) {
  const id = part.chart === "trend" && view.period.days === 1 ? "hours" : part.chart;
  const chart = chartOf(view.sheet, id) ?? (ask.view === "chart" ? chartOf(view.sheet, view.sheet.charts[0]?.id) : undefined);
  const worth = chart && chart.rows.filter((r) => chart.series.some((s) => number(r[s.key]))).length > 1;
  return worth && (ask.view === "chart" || view.period.days > 1 || chart.type === "bars") ? chart : undefined;
}

const basis = (asking: Asking, view: OpenTab, name: string, filters: string[]) => basisOf(asking, { period: name, from: view.period.from, to: view.period.to, running: view.period.running, filters });
const sourceOf = (view: OpenTab, part: SheetPart) => ({ label: `${view.group} › ${view.title}`, href: hrefOf(part.page, part.tab, view.period.key === "custom" ? { period: "custom", from: view.period.from, to: view.period.to } : { period: view.period.key }) });

/** "Masala Chai" answers to "chai", and a longer name wins over a shorter one. */
export function named<T>(rows: T[], subject: string | undefined, name: (row: T) => string): T[] {
  const words = (subject ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return [];
  const score = (row: T) => { const own = name(row).toLowerCase(); return words.filter((w) => own.includes(w) || (w.length > 4 && own.includes(w.replace(/s$/, "")))).length; };
  const best = Math.max(0, ...rows.map(score));
  return best ? rows.filter((r) => score(r) === best) : [];
}

/** Figures of one report for one period, said in a sentence and shown beside their source. */
export async function sheetAnswer(asking: Asking, ask: Ask): Promise<AnswerPart> {
  const topic = topicOf(ask.topic);
  const part = topic.sheet!;
  const spec: PeriodSpec = ask.period ?? { key: topic.period! };
  if (ask.versus) return compareAnswer(asking, ask, part, spec, ask.versus);

  const { language } = asking;
  const view = await read(asking, part, periodQuery(spec));
  const { sheet } = view;
  const name = periodName(spec, language, view.period.to);
  const { table, filters } = tableFor(asking, ask, part, sheet);
  const base = { source: sourceOf(view, part), basis: basis(asking, view, name, filters), notices: notices(sheet) };
  const money = (value: number | null, unit: Unit) => amount(asking, value, unit);

  if (ask.topic === "recommendations") return adviceAnswer(asking, view, base, name);

  // A dish, a person or a table that was named gets its own line.
  const rowsSource = part.table && sheet.tables.find((t) => t.id === part.table!.id);
  const own = rowsSource && ["dishes", "recipes", "staff", "riders", "tables", "matrix", "categories", "combos", "suppliers"].includes(rowsSource.id) ? named(rowsSource.rows, ask.subject, (r) => String(r.name)) : [];
  if (own.length && own.length <= 12 && table) {
    const first = own[0], [lead, ...others] = table.columns.filter((c) => c.key !== "name");
    return { ...base, text: own.length === 1 ? figure(language, `${first.name}, ${lead.label}`, name, [money(number(first[lead.key]), lead.unit), ...others.slice(0, 1).map((c) => `${c.label} ${typeof first[c.key] === "string" ? first[c.key] : money(number(first[c.key]), c.unit)}`)].join(", ")) : pick(language, `${own.length} lines match "${ask.subject}":`, `"${ask.subject}" se ${own.length} cheezein milti hain:`, `"${ask.subject}" سے ${own.length} چیزیں ملتی ہیں:`), table: { ...table, rows: own, note: undefined } };
  }

  // One payment method or one kind of order is a part of the total, so its own sum is said.
  if (table && filters.length) return partAnswer(asking, ask, { ...base, table }, name, table);

  const wanted = ask.focus && sheet.cards.find((c) => c.key === ask.focus);
  const main = wanted || sheet.cards.find((c) => c.key === part.main);
  if (ask.focus && !wanted && !main) return { ...base, text: SAY.noRight(language, label(topic.name.en, language)) };
  const cards = (main ? [main, ...part.cards.filter((k) => k !== main.key).flatMap((k) => sheet.cards.find((c) => c.key === k) ?? [])] : []).slice(0, 6).map((c) => translated(asking, c));
  const chart = ask.view === "table" ? undefined : chartFor(ask, part, view);

  let text: string;
  if (ask.rank && table) {
    const top = table.rows[0];
    const key = table.columns.find((c) => c.key === part.table!.sort);
    text = top && key ? figure(language, ask.rank === "bottom" ? pick(language, "The lowest", "Sab se kam", "سب سے کم") : topic.name[language], name, `${top.name}, ${money(number(top[key.key]), key.unit)}${key.key === "quantity" ? pick(language, " sold", " biki", " فروخت") : ""}`) : SAY.noData(language, topic.name[language]);
    if (!key && !top && rowsSource && !rowsSource.columns.some((c) => c.key === part.table!.sort)) text = SAY.noRight(language, topic.name[language]);
  } else if (main) {
    const shown = [main.text, main.value === null && !main.text ? null : money(main.value, main.unit)].filter(Boolean).join(", ");
    text = shown ? figure(language, label(main.label, language), / now$/.test(main.label) ? "" : name, shown) : `${SAY.noData(language, label(main.label, language))} ${language === "en" ? main.help : ""}`.trim();
    if (main.growth && main.value !== null) text += ` ${changeText(language, main.growth.change, money(main.growth.previous, main.unit), spec.key === "today" ? pick(language, "the same part of yesterday", "kal isi waqt tak", "کل اسی وقت تک") : SAY.before(language, view.period.running))}`;
  } else if (table?.rows.length || chart) text = figure(language, topic.name[language], name, pick(language, table ? `${table.rows.length} shown` : "see the chart", table ? `${table.rows.length} neeche hain` : "chart dekhein", table ? `${table.rows.length} نیچے ہیں` : "چارٹ دیکھیں"));
  else text = sheet.notices[0]?.text ?? SAY.noData(language, topic.name[language]);

  const caution = main?.caution ? [{ tone: "warning" as const, text: `${label(main.label, language)}: ${main.caution}` }] : [];
  return { ...base, text, cards, charts: chart ? [chart] : undefined, table: table?.rows.length ? table : undefined, notices: [...caution, ...lateNight(asking, spec), ...base.notices], suggestions: nextSteps(ask, spec, language) };
}

/** After midnight, before closing, people still mean the evening that is going on. Reports count the new date. */
function lateNight({ profile, now, language }: Asking, spec: PeriodSpec): Notice[] {
  const { openingTime, closingTime, timezone } = profile;
  if (spec.key !== "today" || !openingTime || !closingTime || closingTime >= openingTime) return [];
  const time = now.toLocaleTimeString("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  return time < closingTime ? [{ tone: "info", text: pick(language, `It is after midnight and you close at ${closingTime}. Orders served since midnight count for the new date. Ask for yesterday to see the evening before.`, `Raat 12 baj chuke hain aur aap ${closingTime} par band karte hain. 12 ke baad ke orders nayi tareekh mein ginay jate hain. Shaam ki sales ke liye "kal" poochein.`, `رات کے 12 بج چکے ہیں اور آپ ${closingTime} پر بند کرتے ہیں۔ 12 کے بعد کے آرڈرز نئی تاریخ میں گنے جاتے ہیں۔ شام کی فروخت کے لیے "کل" پوچھیں۔`) }] : [];
}

function partAnswer(asking: Asking, ask: Ask, base: Frame, name: string, table: Table): AnswerPart {
  const { language } = asking;
  const key = table.id === "channels" ? (ask.focus === "orders" ? "orders" : "net") : "taken";
  const unit: Unit = key === "orders" ? "NUMBER" : "MONEY";
  const sum = (rows: Row[]) => sumMoney(rows.map((r) => Number(r[key] ?? 0)));
  const split = ask.methods?.includes("CASH") && ask.methods.length > 1;
  const cash = table.rows.filter((r) => r.id === "CASH"), other = table.rows.filter((r) => r.id !== "CASH");
  const shown = (value: number) => amount(asking, value, unit);
  const what = split ? "" : table.rows.length === 1 ? String(table.rows[0].name) : (base.basis?.filters ?? []).join(", ");
  const total = key === "orders" ? label("Orders", language) : table.id === "channels" ? label("Net sales", language) : label("Money received", language);
  return { ...base, text: split
    ? figure(language, total, name, `${label("Cash", language)} ${shown(sum(cash))}, ${label("Online", language)} ${shown(sum(other))}`)
    : figure(language, `${what}, ${total}`, name, shown(sum(table.rows))), table: table.rows.length ? table : undefined };
}

function adviceAnswer(asking: Asking, view: OpenTab, base: Frame, name: string): AnswerPart {
  const { language } = asking;
  const { insights } = (view.sheet.extra ?? { insights: [] }) as { insights: { id: string; tone: "good" | "bad" | "info"; text: string; detail: string; href: string }[] };
  const items = insights.slice(0, 8).map((i): Item => ({ id: i.id, title: i.text, subtitle: i.detail, tone: i.tone === "info" ? "plain" : i.tone, href: i.href, badge: NEXT_STEP[i.id.split(":")[0]]?.[language] }));
  return {
    ...base, items,
    text: items.length ? figure(language, topicOf("recommendations").name[language], name, pick(language, `${items.length} points from your records`, `aap ke record se ${items.length} baatein`, `آپ کے ریکارڈ سے ${items.length} باتیں`)) : pick(language, `Nothing stands out ${name}.`, `${name} koi khaas baat nahi mili.`, `${name} کوئی خاص بات نہیں ملی۔`),
    notices: [{ tone: "info", text: pick(language, "These points come from fixed rules over your own figures. They say what changed, not why. Check the linked report before you act.", "Yeh baatein aap ke apne figures par muqarrar usoolon se bani hain. Yeh batati hain kya badla, kyun nahi. Amal se pehle report dekh lein.", "یہ باتیں آپ کے اپنے اعداد پر مقررہ اصولوں سے بنی ہیں۔ یہ بتاتی ہیں کیا بدلا، کیوں نہیں۔ عمل سے پہلے رپورٹ دیکھ لیں۔") }],
  };
}

const step = (en: string, roman: string, ur: string) => ({ en, roman, ur });
/** What a person could look at next for each kind of finding. */
const NEXT_STEP: Record<string, Record<Asking["language"], string>> = {
  losing: step("Review price or recipe", "Qeemat ya recipe dekhein", "قیمت یا ترکیب دیکھیں"), costs: step("Add the recipe", "Recipe shamil karein", "ترکیب شامل کریں"), waste: step("Check waste reasons", "Ziyan ki wajah dekhein", "ضیاع کی وجہ دیکھیں"),
  price: step("Compare suppliers", "Suppliers ka muqabla karein", "سپلائرز کا موازنہ کریں"), complaint: step("Check this dish", "Is dish ko dekhein", "اس ڈش کو دیکھیں"), alerts: step("Review alerts", "Alerts dekhein", "الرٹس دیکھیں"), target: step("See the target", "Target dekhein", "ہدف دیکھیں"),
  weekday: step("Plan staff for it", "Staff ki planning karein", "عملے کی منصوبہ بندی کریں"), sales: step("See sales", "Sales dekhein", "فروخت دیکھیں"), channel: step("See order types", "Order types dekhein", "آرڈر کی اقسام دیکھیں"), repeat: step("See customers", "Customers dekhein", "گاہک دیکھیں"),
};

/** The same number of days of an earlier period, so a month that has just begun is not put beside a whole one. */
function sameLength(asking: Asking, now: PeriodSpec, before: PeriodSpec): { spec: PeriodSpec; cut: boolean } {
  const zone = asking.profile.timezone;
  const [a, b] = [resolvePeriod(now.key, zone, now, asking.now), resolvePeriod(before.key, zone, before, asking.now)];
  const days = (p: { from: string; to: string }) => Math.round((Date.parse(p.to) - Date.parse(p.from)) / 86_400_000) + 1;
  const running = asking.now < a.end;
  return running && days(b) > days(a) ? { spec: { key: "custom", from: b.from, to: addDays(b.from, days(a) - 1) }, cut: true } : { spec: before, cut: false };
}

async function compareAnswer(asking: Asking, ask: Ask, part: SheetPart, spec: PeriodSpec, versus: PeriodSpec): Promise<AnswerPart> {
  const { language } = asking;
  const aligned = sameLength(asking, spec, versus);
  const [now, before] = await Promise.all([read(asking, part, periodQuery(spec)), read(asking, part, periodQuery(aligned.spec))]);
  const names = [periodName(spec, language, now.period.to), aligned.cut ? [...new Set([dayName(aligned.spec.from!), dayName(aligned.spec.to!)])].join(" – ") : periodName(versus, language, before.period.to)];
  // Today is set against yesterday at the same hour, which the report already works out.
  const sameHour = spec.key === "today" && versus.key === "yesterday";
  const keys = [...new Set([...(ask.focus ? [ask.focus] : []), part.main, ...part.cards])].filter(Boolean);
  const lines = keys.flatMap((key) => {
    const a = now.sheet.cards.find((c) => c.key === key), b = before.sheet.cards.find((c) => c.key === key);
    if (!a || !b || a.value === null || b.value === null || a.unit === "TEXT") return [];
    const set = sameHour ? (a.growth?.previous ?? null) : b.value;
    return [{ card: a, whole: b.value, ...growth(a.value, set ?? 0), known: set !== null }];
  });
  const part2 = { source: sourceOf(now, part), basis: { ...basis(asking, now, `${names[0]} / ${names[1]}`, []), from: now.period.from, to: now.period.to } };
  if (!lines.length) return methodCompare(asking, ask, part, now, before, names, part2);
  const first = lines[0];
  const shown = (value: number, unit: Unit) => amount(asking, value, unit);
  const against = sameHour ? pick(language, "the same part of yesterday", "kal isi waqt tak", "کل اسی وقت تک") : names[1];
  const table: Table = {
    id: "compare", title: `${names[0]} / ${names[1]}`,
    columns: [col("name", label("Figure", language)), col("now", names[0]), ...(sameHour ? [col("same", pick(language, "Yesterday, same time", "Kal, isi waqt", "کل، اسی وقت"))] : []), col("before", sameHour ? pick(language, "Yesterday, whole day", "Kal, poora din", "کل، پورا دن") : names[1]), share("change", label("Change", language))],
    rows: lines.map((l) => ({ id: l.card.key, name: label(l.card.label, language), now: shown(l.value, l.card.unit), ...(sameHour ? { same: l.known ? shown(l.previous, l.card.unit) : "—" } : {}), before: shown(l.whole, l.card.unit), change: l.known ? l.change : null })),
  };
  const wanted = ask.view === "chart" || !ask.view;
  const chart: Chart = { id: "compare", title: label(first.card.label, language), type: "bars", unit: first.card.unit, series: [{ key: "value", label: label(first.card.label, language) }], rows: [{ at: "now", label: names[0], value: first.value }, { at: "before", label: against, value: first.previous }] };
  return {
    ...part2, table, charts: wanted && first.known ? [chart] : undefined,
    text: `${figure(language, label(first.card.label, language), names[0], shown(first.value, first.card.unit))} ${changeText(language, first.known ? first.change : null, shown(first.previous, first.card.unit), against)}`,
    notices: [
      ...(aligned.cut ? [{ tone: "info" as const, text: pick(language, "The current period is not over, so it is compared with the same number of days.", "Maujooda arsa abhi jari hai, is liye utne hi dinon se muqabla hai.", "موجودہ عرصہ ابھی جاری ہے، اس لیے اتنے ہی دنوں سے موازنہ ہے۔") }] : []),
      ...notices(now.sheet),
    ],
  };
}

/** Reports without headline figures, and questions about one method or channel, are compared line by line. */
function methodCompare(asking: Asking, ask: Ask, part: SheetPart, now: OpenTab, before: OpenTab, names: string[], base: Frame): AnswerPart {
  const { language } = asking;
  const key = part.table?.sort;
  const [a, b] = [now, before].map((v) => v.sheet.tables.find((t) => t.id === part.table?.id));
  const unit = a?.columns.find((c) => c.key === key)?.unit;
  if (!a || !b || !key || !unit) return { ...base, text: SAY.noData(language, topicOf(ask.topic).name[language]) };
  const rows = a.rows.slice(0, ask.limit ?? 8).map((r): Row => { const old = Number(b.rows.find((x) => x.id === r.id)?.[key] ?? 0); return { id: r.id, name: r.name, now: number(r[key]), before: old, change: percent(Number(r[key] ?? 0) - old, old) }; });
  return { ...base, text: figure(language, topicOf(ask.topic).name[language], `${names[0]} / ${names[1]}`, `${rows.length}`), table: { id: "compare", title: names.join(" / "), columns: [col("name", label("Name", language)), { key: "now", label: names[0], unit }, { key: "before", label: names[1], unit }, share("change", label("Change", language))], rows } };
}

/** Short follow-ups that the next question can build on. */
function nextSteps(ask: Ask, spec: PeriodSpec, language: Asking["language"]): string[] {
  const versus = spec.key === "today" ? pick(language, "Compare with yesterday", "Kal se muqabla karo", "کل سے موازنہ کرو") : spec.key === "this_month" ? pick(language, "Compare with last month", "Pichle mahine se muqabla karo", "پچھلے مہینے سے موازنہ کرو") : spec.key === "this_week" ? pick(language, "Compare with last week", "Pichle hafte se muqabla karo", "پچھلے ہفتے سے موازنہ کرو") : "";
  return [spec.key === "today" ? pick(language, "What about yesterday?", "Aur kal?", "اور کل؟") : "", versus, ask.view === "chart" ? "" : pick(language, "Show this in a chart", "Is ka chart dikhao", "اس کا چارٹ دکھاؤ")].filter(Boolean);
}
