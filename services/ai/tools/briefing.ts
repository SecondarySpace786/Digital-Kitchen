import "server-only";
import type { AnswerPart, Item } from "@/lib/ai/answer";
import type { Ask } from "@/lib/ai/ask";
import { pick } from "@/lib/ai/phrases";
import type { PeriodSpec } from "@/lib/ai/periods";
import { topicOf, type TopicId } from "@/lib/ai/topics";
import { can } from "@/lib/access";
import type { Card } from "@/lib/analytics/sheet";
import { getZonedParts } from "@/lib/timezone";
import { basisOf, type Asking, type Tool } from "../context";
import { complaints } from "./guests";
import { deliveries, onDuty, riders } from "./people";
import { liveOrders } from "./orders";
import { sheetAnswer } from "./sheet";
import { balances, expiring, lowStock } from "./stock";
import { bookings } from "./tables";

type Part = "morning" | "afternoon" | "evening";
const NAMES: Record<Part | "week" | "month", Record<Asking["language"], string>> = {
  morning: { en: "Morning briefing", roman: "Subah ki briefing", ur: "صبح کی بریفنگ" }, afternoon: { en: "Afternoon update", roman: "Dopahar ki update", ur: "دوپہر کی اپڈیٹ" }, evening: { en: "End-of-day summary", roman: "Din ka khulasa", ur: "دن کا خلاصہ" },
  week: { en: "Weekly summary", roman: "Hafte ka khulasa", ur: "ہفتے کا خلاصہ" }, month: { en: "Monthly summary", roman: "Mahine ka khulasa", ur: "مہینے کا خلاصہ" },
};

export const partOfDay = (now: Date, timeZone: string): Part => { const { hour } = getZonedParts(now, timeZone); return hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : "evening"; };

/** Checks that need a person today. Each one is the normal answer to that question, so the two can never disagree. */
const CHECKS: [TopicId, Tool, Partial<Ask>, Part[]][] = [
  ["bookings", bookings, {}, ["morning", "afternoon"]], ["liveOrders", liveOrders, {}, ["afternoon", "evening"]], ["lowStock", lowStock, {}, ["morning", "evening"]], ["expiring", expiring, {}, ["morning"]], ["onDuty", onDuty, {}, ["morning", "afternoon"]],
  ["complaints", complaints, {}, ["morning", "afternoon", "evening"]], ["deliveries", deliveries, { late: true }, ["afternoon", "evening"]], ["riders", riders, { focus: "cash" }, ["evening"]], ["supplierBalances", balances, {}, ["morning"]], ["bookings", bookings, { tomorrow: true }, ["evening"]],
];
const FIGURES: [TopicId, string[]][] = [["sales", ["net", "orders", "average", "refund"]], ["profit", ["operating"]], ["expenses", ["expenses"]], ["payments", ["taken"]], ["attendance", ["attendance"]]];

/** One summary of figures and open matters, made from the same answers as single questions and without any AI. */
export const briefing: Tool = async (asking, ask): Promise<AnswerPart> => {
  const { actor, language, now, profile } = asking;
  const asked = ask.period?.key;
  const span = asked && /week/.test(asked) ? "week" : asked && /month/.test(asked) ? "month" : null;
  const part = (ask.focus as Part | undefined) ?? partOfDay(now, profile.timezone);
  // In the morning there is hardly any "today" yet, so the figures are those of the day before.
  const period: PeriodSpec = span ? ask.period! : { key: part === "morning" ? "yesterday" : "today" };
  const quietly = (work: Promise<AnswerPart>) => work.catch((error) => { console.error("[AI_BRIEFING]", error); return null; });
  const mine = <T extends [TopicId, ...unknown[]]>(list: T[]) => list.filter(([topic]) => can(actor, ...topicOf(topic).any));

  const [figures, checks] = await Promise.all([
    Promise.all(mine(FIGURES).map(async ([topic, keys]) => ({ keys, answer: await quietly(sheetAnswer(asking, { topic, language, period })) }))),
    span ? [] : Promise.all(mine(CHECKS).filter(([, , , when]) => when.includes(part)).map(async ([topic, tool, more]) => ({ topic, answer: await quietly(tool(asking, { topic, language, ...more })) }))),
  ]);
  const cards = figures.flatMap(({ keys, answer }) => (answer?.cards ?? []).filter((c) => keys.includes(c.key) && c.value !== null)).slice(0, 8) as Card[];
  const failed = [...figures, ...checks].some((f) => !f.answer);
  const items = checks.flatMap(({ topic, answer }, i): Item[] => (answer ? [{ id: `${topic}${i}`, title: answer.text, href: answer.source?.href, tone: answer.items?.some((x) => x.tone === "bad") ? "bad" : answer.items?.some((x) => x.tone === "warning") ? "warning" : "plain" }] : []));
  const first = figures[0]?.answer;
  return {
    text: [`${NAMES[span ?? part][language]}.`, first?.text ?? pick(language, "Your role sees no sales figures, so here is what is open now.", "Aap ka role sales nahi dekhta, is liye yeh khule kaam hain.", "آپ کا کردار فروخت نہیں دیکھتا، اس لیے یہ کھلے کام ہیں۔")].join(" "),
    cards, items,
    notices: [...(failed ? [{ tone: "warning" as const, text: pick(language, "One part could not be read just now and is left out.", "Ek hissa abhi parha nahi ja saka, is liye shamil nahi.", "ایک حصہ ابھی پڑھا نہیں جا سکا، اس لیے شامل نہیں۔") }] : []), ...figures.flatMap((f) => f.answer?.notices ?? []).filter((n, i, all) => all.findIndex((x) => x.text === n.text) === i).slice(0, 4)],
    source: first?.source, basis: first?.basis ?? basisOf(asking), suggestions: [pick(language, "What needs attention?", "Kis cheez par tawajjo chahiye", "کن باتوں پر توجہ چاہیے")],
  };
};
