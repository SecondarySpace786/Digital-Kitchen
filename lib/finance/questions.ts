import type { PeriodKey } from "./period";

const ABOUT_MONEY = /profit|loss|expens|sales|revenue|cash|bank balance|payable|receivable|owe|budget|food cost|salar|munafa|nuqsan|kharch|bikri|udhaar|منافع|نقصان|خرچ|فروخت|ادھار/i;

export const isFinanceQuestion = (question: string) => ABOUT_MONEY.test(question);

export function periodAsked(question: string): PeriodKey {
  if (/today|aaj|آج/i.test(question)) return "today";
  if (/yesterday|\bkal\b|کل/i.test(question)) return "yesterday";
  if (/last month|pichl[ae] mah|گزشتہ ماہ/i.test(question)) return "last_month";
  if (/week|haft|ہفت/i.test(question)) return "this_week";
  if (/year|saal|سال/i.test(question)) return "this_year";
  return "this_month";
}
