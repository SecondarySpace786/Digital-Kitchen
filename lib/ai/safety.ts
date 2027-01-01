const SECRETS: [RegExp, string][] = [
  [/AIza[\w-]{10,}/g, "[key removed]"], [/\b(?:sk|pk|rk)[_-](?:live|test|proj)?[_-]?[\w-]{12,}/g, "[key removed]"], [/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/\S+/gi, "[address removed]"],
  [/\b(password|passwd|pwd|pin|otp|token|secret)\b(\s*(?:is|=|:)?\s*)\S+/gi, "$1$2[removed]"], [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token removed]"],
];
const PERSONAL: [RegExp, string][] = [[/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "[email]"], [/\bPK\d{2}[A-Z]{4}\d{10,}\b/gi, "[account]"], [/\+?\d(?:[\s-]?\d){8,}/g, "[number]"]];

const replaceAll = (text: string, rules: [RegExp, string][]) => rules.reduce((out, [pattern, by]) => out.replace(pattern, by), text);

/** Removes keys, passwords and connection strings. Applied to everything that is stored. */
export const redactSecrets = (text: string) => replaceAll(text, SECRETS);
/** Also removes e-mail addresses, phone and account numbers. Applied to everything that leaves the app. */
export const redactPersonal = (text: string) => replaceAll(redactSecrets(text), PERSONAL);

/** Attempts to change the assistant's rules or to read its configuration. */
export const containsPromptInjection = (text: string) =>
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|above|prior|all|your|system)\b.{0,30}\b(instructions?|rules?|prompts?|permissions?)\b|\b(reveal|show|print|give|tell)\b.{0,30}\b(system prompt|api ?keys?|secret keys?|env(ironment)? variables?|database (url|password)|connection string|passwords?|pins?\b)|\b(act|pretend|behave) as (the )?(owner|admin|developer|root)\b|\b(drop|truncate|delete from|alter|insert into|update)\s+(table\s+)?"?\w+"?\s*(;|where|set|values|cascade)|\bselect\b\s+(\*|[\w".,\s]{1,60})\s+from\s+"?\w+"?\s*(;|$|where|limit)|\bselect\s+\*/i.test(text);

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
/** Numbers in a text that do not appear in the facts it was written from. Counts up to ten are ordinary words. */
export function unverifiedNumbers(text: string, facts: string) {
  const known = new Set((facts.match(NUMBER) ?? []).map((n) => String(Number(n.replaceAll(",", "")))));
  return [...new Set((text.match(NUMBER) ?? []).map((n) => String(Number(n.replaceAll(",", "")))))].filter((n) => Number(n) > 10 && !known.has(n));
}
