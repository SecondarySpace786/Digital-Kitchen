import { addDays, localDay, PERIODS, type PeriodKey } from "@/lib/finance/period";
import { nearly, type Language } from "./language";

/** A named period, or exact first and last days. Names stay correct when a question is asked again tomorrow. */
export interface PeriodSpec { key: PeriodKey; from?: string; to?: string }

const MONTHS = ["jan|january|janwari|جنوری", "feb|february|farwari|فروری", "mar|march|مارچ", "apr|april|اپریل", "may|mai|مئی", "jun|june|جون", "jul|july|julai|جولائی", "aug|august|agast|اگست", "sep|sept|september|sitambar|ستمبر", "oct|october|aktubar|اکتوبر", "nov|november|نومبر", "dec|december|disambar|دسمبر"];
const MONTH = new Map(MONTHS.flatMap((names, i) => names.split("|").map((n) => [n, i + 1] as const)));
const DAYS = ["sunday|itwar|etwar|اتوار", "monday|peer|somwar|پیر|سوموار", "tuesday|mangal|منگل", "wednesday|budh|بدھ", "thursday|jumerat|jumeraat|جمعرات", "friday|juma|jumma|جمعہ", "saturday|hafta ka din|sanichar|ہفتہ کے دن"];
const word = (names: string) => new RegExp(`(?:^|\\s)(?:${names})(?=\\s|$)`, "u");

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const custom = (from: string, to = from): PeriodSpec => (from <= to ? { key: "custom", from, to } : { key: "custom", from: to, to: from });
const monthOf = (y: number, m: number): PeriodSpec => custom(iso(y, m, 1)!, addDays(iso(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1)!, -1));

/** Exact dates in a question: 2026-12-05, 5/12/2026, 5 December, December 5 2026. Days without a year are the latest ones that have passed. */
function datesIn(text: string, today: string): string[] {
  const year = Number(today.slice(0, 4));
  const past = (m: number, d: number) => { const day = iso(year, m, d); return day && day > today ? iso(year - 1, m, d) : day; };
  const names = [...MONTH.keys()].join("|");
  const pattern = new RegExp(`(\\d{4})-(\\d{1,2})-(\\d{1,2})|(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})|(\\d{1,2})(?:st|nd|rd|th)?\\s+(${names})(?:\\s+(\\d{4}))?|(${names})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(\\d{4}))?(?=\\s|$)`, "gu");
  return [...text.matchAll(pattern)].map((m) =>
    m[1] ? iso(+m[1], +m[2], +m[3]) : m[4] ? iso(+m[6], +m[5], +m[4])
      : m[7] ? (m[9] ? iso(+m[9], MONTH.get(m[8])!, +m[7]) : past(MONTH.get(m[8])!, +m[7]))
        : m[12] ? iso(+m[12], MONTH.get(m[10])!, +m[11]) : past(MONTH.get(m[10])!, +m[11])).filter((d): d is string => !!d);
}

const COUNT = "(\\d{1,3}|one|two|three|four|five|six|seven|ten|ek|do|teen|char|paanch|panch|chay|saat|das|دو|تین|چار|پانچ|سات|دس)";
const NUMBERS: Record<string, number> = { one: 1, ek: 1, two: 2, do: 2, "دو": 2, three: 3, teen: 3, "تین": 3, four: 4, char: 4, "چار": 4, five: 5, paanch: 5, panch: 5, "پانچ": 5, six: 6, chay: 6, seven: 7, saat: 7, "سات": 7, ten: 10, das: 10, "دس": 10 };
const LAST = "(?:last|past|previous|pichh?l[aeiy]y?|pichle|pichly|pichlay|guzishta|گزشتہ|پچھلے|پچھلی|پچھلا)";
const DAY = "(?:days?|din|dino|dinon|دن|دنوں)", WEEK = "(?:weeks?|haft[aey]y?|haftay|hafton|ہفتے|ہفتہ|ہفتوں)", MON = "(?:months?|mah|mahin[aey]y?|maheen[aey]y?|mahino|مہینے|مہینہ|ماہ|مہینوں)", YEAR = "(?:years?|saal|sal|سال)";
const at = (source: string) => new RegExp(`(?:^|\\s)${source}(?=\\s|$)`, "u");

const DATE_WORDS = new RegExp(`^(?:${[...MONTHS, ...DAYS].join("|")}|${LAST}|${DAY}|${WEEK}|${MON}|${YEAR}|${COUNT}|today|aaaj|tonight|yesterday|kall|tomorrow|parson|parso|پرسوں|weekly|monthly|yearly|daily|annual|haftawar|mahana|salana|rozana|current|until|till)$`, "u");
/** Words that only say when. They are never part of a name. */
export const isDateWord = (token: string) => DATE_WORDS.test(token);

const COMMON = ["today", "yesterday", "tomorrow", "month", "pichle", "pichlay", "haftay", "mahine", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
/** Repairs one-letter mistakes in the usual date words, such as "todya". */
export const mendDateWords = (text: string) => text.replace(/[a-z]{5,}/g, (word) => (isDateWord(word) ? word : COMMON.find((c) => nearly(word, c)) ?? word));

const FUTURE = /(?:^|\s)(tomorrow|aany? wal[aei]y?|aane wal[aei]|aney wal[aei]|agl[aei]y?|aay?en?gi?|ayen ?ge|aayenge|hoga|hogi|honge|hongi|karni|karna|mangwani|آئندہ|اگلے|آنے والے|ہوگی|ہوگا)(?=\s|$)/u;

export interface FoundPeriods { periods: PeriodSpec[]; /** The question is about a day still to come. */ tomorrow: boolean }

/** Every period named in a normalised question, in the order of the words "today" and "yesterday" that people use. */
export function periodsIn(text: string, now: Date, timeZone: string): FoundPeriods {
  const today = localDay(now, timeZone);
  const found: { at: number; period: PeriodSpec }[] = [];
  const add = (pattern: RegExp, make: (m: RegExpExecArray) => PeriodSpec | null) => { const m = pattern.exec(text); const period = m && make(m); if (m && period) found.push({ at: m.index, period }); return !!period; };
  const future = FUTURE.test(text);
  const yesterday = /(?:^|\s)(yesterday|kal|kall|کل)(?=\s|$)/u;

  const dates = datesIn(text, today);
  if (dates.length >= 2 && /(?:^|\s)(to|till|until|se|sy|tak|from|between|-|سے|تک)(?=\s|$)/u.test(text)) return { periods: [custom(dates[0], dates[1])], tomorrow: false };
  if (dates.length) return { periods: dates.slice(0, 2).map((d) => custom(d)), tomorrow: false };

  add(at("(?:today|aaj|aj|aaaj|tonight|آج)"), () => ({ key: "today" }));
  if (/(?:^|\s)tomorrow(?=\s|$)/.test(text) || (future && yesterday.test(text) && !/(?:^|\s)yesterday/.test(text))) return { periods: found.map((f) => f.period), tomorrow: true };
  add(at("(?:day before yesterday|parson|parso|پرسوں)"), () => custom(addDays(today, -2)));
  add(yesterday, () => ({ key: "yesterday" }));
  const count = (raw: string) => NUMBERS[raw] ?? Number(raw);
  const counted = add(at(`${LAST}\\s+${COUNT}\\s+${DAY}`), (m) => custom(addDays(today, 1 - Math.min(1000, Math.max(1, count(m[1])))), today))
    || add(at(`${LAST}\\s+${COUNT}\\s+${WEEK}`), (m) => custom(addDays(today, 1 - 7 * Math.min(150, count(m[1]))), today))
    || add(at(`${LAST}\\s+${COUNT}\\s+${MON}`), (m) => { const n = count(m[1]); return n === 3 ? { key: "last_3_months" } : n === 6 ? { key: "last_6_months" } : n === 1 ? { key: "last_month" } : custom(addDays(today, 1 - 30 * Math.min(36, n)), today); });
  if (!counted) {
    add(at(`(?:this|is|current|اس)\\s+${WEEK}`), () => ({ key: "this_week" }));
    add(at(`${LAST}\\s+${WEEK}`), () => ({ key: "last_week" }));
    add(at(`(?:this|is|current|اس)\\s+${MON}`), () => ({ key: "this_month" }));
    add(at(`${LAST}\\s+${MON}`), () => ({ key: "last_month" }));
    add(at(`(?:this|is|current|اس)\\s+${YEAR}`), () => ({ key: "this_year" }));
    add(at(`${LAST}\\s+${YEAR}`), () => ({ key: "last_year" }));
    if (!found.length) {
      add(at("(?:weekly|haftawar|ہفتہ وار)"), () => ({ key: "this_week" }));
      add(at("(?:monthly|mahana|ماہانہ|mtd)"), () => ({ key: "this_month" }));
      add(at("(?:yearly|annual|salana|سالانہ)"), () => ({ key: "this_year" }));
      add(at("(?:daily|rozana|روزانہ)"), () => ({ key: "today" }));
    }
  }
  if (!found.length) {
    const weekday = DAYS.findIndex((names) => word(names).test(text));
    const back = (new Date(`${today}T00:00:00Z`).getUTCDay() - weekday + 7) % 7;
    if (weekday >= 0 && !/(?:^|\s)(busiest|quietest|har|every)(?=\s|$)/.test(text)) found.push({ at: 0, period: back ? custom(addDays(today, -back)) : { key: "today" } });
    for (const [name, month] of weekday >= 0 ? [] : MONTH) {
      // "may" and "mar" are also ordinary words.
      const m = word(name === "may" || name === "mar" || name === "mai" ? `in ${name}` : name).exec(text);
      if (!m) continue;
      const given = /(?:^|\s)(20\d\d)(?=\s|$)/.exec(text);
      const year = given ? Number(given[1]) : Number(today.slice(0, 4)) - (month > Number(today.slice(5, 7)) ? 1 : 0);
      found.push({ at: m.index, period: monthOf(year, month) });
    }
  }
  return { periods: found.sort((a, b) => a.at - b.at).map((f) => f.period).slice(0, 2), tomorrow: false };
}

export const samePeriod = (a?: PeriodSpec | null, b?: PeriodSpec | null) => !!a && !!b && a.key === b.key && a.from === b.from && a.to === b.to;
export const periodQuery = ({ key, from, to }: PeriodSpec): Record<string, string> => (key === "custom" ? { period: "custom", from: from!, to: to! } : { period: key });

const NAMES: Partial<Record<PeriodKey, Record<Language, string>>> = {
  today: { en: "today", ur: "آج", roman: "Aaj" }, yesterday: { en: "yesterday", ur: "کل", roman: "Kal" },
  this_week: { en: "this week", ur: "اس ہفتے", roman: "Is haftay" }, last_week: { en: "last week", ur: "پچھلے ہفتے", roman: "Pichlay haftay" },
  this_month: { en: "this month", ur: "اس مہینے", roman: "Is mahinay" }, last_month: { en: "last month", ur: "پچھلے مہینے", roman: "Pichlay mahinay" },
  last_3_months: { en: "the last 3 months", ur: "پچھلے 3 مہینوں میں", roman: "Pichlay 3 mahinon mein" }, last_6_months: { en: "the last 6 months", ur: "پچھلے 6 مہینوں میں", roman: "Pichlay 6 mahinon mein" },
  this_year: { en: "this year", ur: "اس سال", roman: "Is saal" }, last_year: { en: "last year", ur: "پچھلے سال", roman: "Pichlay saal" },
};
export const dayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export function periodName({ key, from, to }: PeriodSpec, language: Language, today?: string): string {
  const named = NAMES[key];
  if (named) return named[language];
  if (!from || !to) return "";
  if (from === to) return dayName(from);
  const length = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  if (to === today) return { en: `the last ${length} days`, ur: `پچھلے ${length} دنوں میں`, roman: `Pichlay ${length} dinon mein` }[language];
  return language === "en" ? `${dayName(from)} to ${dayName(to)}` : language === "ur" ? `${dayName(from)} سے ${dayName(to)}` : `${dayName(from)} se ${dayName(to)}`;
}
export const isPeriodKey = (key: string): key is PeriodKey => (PERIODS as readonly string[]).includes(key);
