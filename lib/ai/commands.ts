import { normalise } from "./language";

export const ACTION_KINDS = ["expense", "supplier", "purchase", "reservation", "complaint", "dish", "combo", "availability"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/** What a person asked the assistant to prepare. Nothing is saved from this alone. */
export interface Command { kind: ActionKind; amount?: number; /** What is left of the sentence: a title or a name. */ about: string; available?: boolean }

const DO = /(?:^|\s)(add|create|record|make|prepare|draft|new|log|enter|book|reserve|register|set|mark|turn|put|nayi|naya|bana ?o|banao|banado|bana do|darj|likho|likh do|daalo|daal do|shamil|kar ?do|karo|karein|kardo|lagao|شامل|بناؤ|بنا دو|درج|لکھو|کرو|کر دو)(?=\s|$)/gu;
const KINDS: [ActionKind, RegExp][] = [
  ["availability", /(?:^|\s)(?:sold out|unavailable|out of stock|back on sale|back in stock|available|khatam|دستیاب)(?=\s|$)/u],
  ["purchase", /(?:^|\s)(?:purchase order|purchase|po|khareedari|خریداری)(?=\s|$)/u],
  ["expense", /(?:^|\s)(?:expense|expenses|kharcha|kharch|kharche|bill|خرچہ|خرچ)(?=\s|$)/u],
  ["supplier", /(?:^|\s)(?:supplier|vendor|سپلائر)(?=\s|$)/u],
  ["reservation", /(?:^|\s)(?:reservation|booking|table booking|بکنگ)(?=\s|$)/u],
  ["complaint", /(?:^|\s)(?:complaint|shikayat|شکایت)(?=\s|$)/u],
  ["combo", /(?:^|\s)(?:combo|deal|کومبو)(?=\s|$)/u],
  ["dish", /(?:^|\s)(?:dish|menu item|ڈش)(?=\s|$)/u],
];
const QUESTION = /(?:^|\s)(how|what|which|why|who|when|show|list|total|kitn[aeiy]+|kya|kon|konsa|konsi|dikhao|batao|کتن[اےی]|کیا|دکھاؤ|بتاؤ)(?=\s|$)/u;
const FILLER = /(?:^|\s)(a|an|the|of|for|to|as|is|on|from|please|ka|ki|ke|ko|hai|mera|meri|order|item|status|rupees|rs|pkr|usd|کا|کی|کو|ہے)(?=\s|$)/gu;
const AMOUNT = /(?:^|\s)(\d+(?:\.\d{1,2})?)(k|thousand|hazar|ہزار)?(?=\s|$)/u;

/** Recognises "add an expense of 5000 for gas". Questions are left to the other rules. */
export function commandIn(question: string): Command | null {
  const text = normalise(question.replace(/(\d),(?=\d{3})/g, "$1"));
  if (QUESTION.test(text) || !DO.test(text)) { DO.lastIndex = 0; return null; }
  DO.lastIndex = 0;
  const kind = KINDS.find(([, pattern]) => pattern.test(text));
  if (!kind) return null;
  const amount = kind[0] === "availability" ? null : AMOUNT.exec(text);
  let about = text.replace(kind[1], " ").replace(DO, " ");
  if (amount) about = about.replace(amount[0], " ");
  for (let i = 0; i < 2; i++) about = about.replace(FILLER, " ");
  return {
    kind: kind[0], about: about.replace(/\s+/g, " ").trim().slice(0, 80), ...(amount && { amount: Number(amount[1]) * (amount[2] ? 1000 : 1) }),
    ...(kind[0] === "availability" && { available: !/sold out|unavailable|out of stock|khatam/.test(text) }),
  };
}
