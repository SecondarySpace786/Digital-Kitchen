import { COMPLAINT_CATEGORY_GROUPS, type ComplaintPriority } from "@/lib/cx/complaints";

export interface ReviewFacts {
  rating: number;
  text: string;
  /** Scores from 1 to 5 the guest gave to parts of the visit. */
  food?: number | null;
  service?: number | null;
  ambience?: number | null;
  value?: number | null;
  wouldRecommend?: boolean | null;
}

export type Verdict = "COMPLAINT" | "UNSURE" | "NORMAL";
export type CheckMethod = "RATING" | "LOCAL" | "GEMINI";

export interface ReviewCheck {
  verdict: Verdict;
  method: CheckMethod;
  confidence: number;
  categories: string[];
  priority: ComplaintPriority;
  title: string;
  summary: string;
  dish: string | null;
}

/** Whole-word matching that also works for Urdu, where \b does not. */
const words = (source: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${source})(?![\\p{L}\\p{M}])`, "u");

const NOT_AFTER = words("nahi+n?|nai|nhi+|nahe+n?|na|نہیں|نہ|نہی");
const NOT_BEFORE = words("not|no|never|without|isn'?t|wasn'?t|weren'?t|didn'?t|don'?t|doesn'?t|aren'?t|bina|baghair|نہ|بغیر");
const SHOULD = words("should|shouldn'?t|hona chah?i?ye|hone chah?i?ye|honi chah?i?ye|ہون[ایے] چاہ[یئ]ے");
const NO_PROBLEM = words("(?:no|zero|not any|without any) (?:complaints?|issues?|problems?)|(?:koi|kisi) (?:shikaya?t|masla|issue|problem)(?: \\p{L}+)? (?:nahi+n?|nai|nhi)|کوئی (?:شکایت|مسئلہ)(?: \\p{L}+)? نہیں");

const DRINK = words("cold (?:drinks?|coffee)|drinks?|coffee|juices?|lassi|shakes?|milkshakes?|ice ?cream|water|pani|soda|cola|pepsi|sprite|mojito|margarita|falooda|a\\.?c\\.?|weather|mausam|پانی|جوس|لسی|شیک|آئس ?کریم|کولڈ ڈرنک");
const DELIVERY = words("deliver(?:y|ies|ed)?|dilivery|delivry|rider|parcel|ڈیلیوری|ڈلیوری|رائیڈر|پارسل");
const BOOKING = words("booking|reservation|reserved|بکنگ|ریزرویشن");
const LATE = "late|slow|slowly|delay(?:ed|s)?|der|dair|deri|dheem[aie]|sust|لیٹ|دیر|سست|تاخیر|سلو";

interface Rule {
  category: string;
  /** The words that name the problem. Saying "not" near them cancels it. */
  problem?: RegExp;
  /** Phrases that are a complaint exactly because of the "not" in them. */
  phrase?: RegExp;
  needs?: RegExp;
  unless?: RegExp;
}

const RULES: Rule[] = [
  { category: "Food temperature", problem: words("cold|thand[aeiyo]+h?|thnd[aeiy]+|tand[aeiy]|ٹھنڈ[ایے]"), needs: DELIVERY },
  { category: "Cold food", problem: words("cold|lukewarm|thand[aeiyo]+h?|thnd[aeiy]+|tand[aeiy]|ٹھنڈ[ایے]"), phrase: words("(?:not|wasn'?t|isn'?t|weren'?t) (?:\\p{L}+ )?(?:hot|warm)|gara?m (?:nahi+n?|nai|nhi|na)|گرم نہیں"), unless: DRINK },
  { category: "Late delivery", problem: words(LATE), needs: DELIVERY },
  { category: "Late delivery", phrase: words("(?:never|not) (?:delivered|on time)"), needs: DELIVERY },
  { category: "Reservation delay", problem: words(LATE), needs: BOOKING },
  { category: "Delayed bill", problem: words(LATE), needs: words("bill|check|بل") },
  { category: "Slow service", problem: words(`${LATE}|waited|waiting|wait too long`), phrase: words("(?:bohat|bahut|buhat|boht|kitna|lamba) (?:intezar|intizar|wait)|(?:took|takes|taking) (?:too long|forever|ages)|بہت انتظار"), unless: words("deliver(?:y|ies|ed)?|dilivery|delivry|rider|parcel|booking|reservation|bill|check|ڈیلیوری|ڈلیوری|رائیڈر|پارسل|بکنگ|بل") },
  { category: "Waiter unavailable", phrase: words("(?:waiter|staff|koi|ویٹر|کوئی|عملہ)(?: \\p{L}+){0,3} (?:nahi+n?|nai|nhi|نہیں) (?:aa?y[aei]|aa? raha|tha|آیا|آئے|تھا)|no ?(?:one|body) (?:came|served|helped|attended)|(?:waiter|staff) never came|ignored us"), unless: words("ra[vw]a?[iy]+a|behaviou?r|attitude|thee?k|ach+[aie]|رویہ|ٹھیک|اچھ[ایے]") },
  { category: "Staff behaviour", problem: words("rude|rudely|impolite|disrespectful|bad ?tameez|batameez|badtameezi?|unprofessional|arrogant|بدتمیز|بدتمیزی|بد اخلاق"), phrase: words("(?:ra[vw]a?[iy]+a|behaviou?r|attitude|رویہ)(?: \\p{L}+){0,3} (?:bad|poor|kharab|bura|ganda|thee?k nahi+n?|acha nahi+n?|خراب|برا|اچھا نہیں)|(?:bad|poor|terrible) (?:behaviou?r|attitude)") },
  { category: "Missing delivery items", problem: words("missing|incomplete|adhoora|ghayab|غائب|ادھورا"), needs: DELIVERY },
  { category: "Missing item", problem: words("missing|incomplete|adhoora|ghayab|غائب|ادھورا"), phrase: words("(?:nahi+n?|nai|nhi) (?:mil[aie]|mili|diy[ae]|di|bhej[aei])|نہیں (?:مل[ایے]|دی|دیا)|(?:forgot|did ?n'?t (?:get|give|receive|bring)|never (?:got|received)|bhool ga[ey]e?)"), unless: words("maza|waiter|jagah|table|discount|time|مزہ") },
  { category: "Incorrect dish", problem: words("wrong|incorrect|gh?ala[td]|galt|غلط"), needs: words("orders?|dish|item|food|khana|cheez|pizza|burger|roll|mil[aie]|آرڈر|کھانا|چیز|ڈش"), unless: words("bill|charge|address|بل") },
  { category: "Incorrect bill", problem: words("extra|over ?charge[ds]?|wrong|incorrect|gh?ala[td]|galt|zyada|ziada|double|twice|غلط|زیادہ|اضافی"), needs: words("bill|charge[sd]?|charging|over ?charge[ds]?|paise|paisay|amount|receipt|بل|پیسے|چارج") },
  { category: "Undercooked food", problem: words("raw|under ?cooked|uncooked|half ?cooked|kach[aeiy]+|kacc?h[aie]|کچ[ایے]"), phrase: words("(?:paka|pak[ie]|gala) (?:hua |hui )?(?:nahi+n?|nai|nhi)|پکا(?: ہوا)? نہیں"), unless: words("kacha aam|raw mango") },
  { category: "Overcooked food", problem: words("over ?cooked|burnt?|burned|jal[aie]+(?: hu[aie])?|جل[ایے](?: ہو?[ایئے]+)?") },
  { category: "Food safety concern", problem: words("food poison(?:ing|ed)?|got sick|fell sick|vomit(?:ing|ed)?|stomach (?:pain|ache)|hair|baal|insects?|cockroach|coc?kroch|fl(?:y|ies)|makh+i|keer?[ae]|worms?|plastic|glass piece|bemar|beemar|بال|مکھی|کیڑ[ایے]|بیمار|کاکروچ"), unless: words("air|hair ?cut") },
  { category: "Allergy-related concern", problem: words("allerg(?:y|ies|ic)(?: reaction)?|الرجی"), needs: words("reaction|got|told|bataya|ignored|despite|phir bhi|ہو گئی|بتایا") },
  { category: "Food freshness", problem: words("stale|spoil(?:t|ed)|rotten|expired|baasi|basi|باسی|سڑ[ایے]"), phrase: words("(?:not|wasn'?t|isn'?t) (?:\\p{L}+ )?fresh|fresh (?:nahi+n?|nai|nhi)|taz[ae] (?:nahi+n?|nai|nhi)|تاز[ہا] نہیں") },
  { category: "Incorrect taste", problem: words("tasteless|bland|too (?:salty|spicy|oily|sweet)|be ?maza|badmaza|awful taste|بے ?مزہ|بد ?ذائقہ"), phrase: words("(?:taste|zaiqa|zaika|ذائقہ)(?: \\p{L}+){0,2} (?:bad|bura|kharab|ganda|acha nahi+n?|خراب|برا|اچھا نہیں)|(?:namak|mirch|oil|tel|نمک|مرچ|تیل) (?:\\p{L}+ )?(?:zyada|ziada|kam|زیادہ|کم)|maza nahi+n? aya|مزہ نہیں آیا") },
  { category: "Incorrect portion size", problem: words("(?:small|tiny|less|kam|choti) (?:portion|quantity|serving|miqdar)"), phrase: words("(?:portion|quantity|miqdar|مقدار)(?: \\p{L}+){0,2} (?:small|tiny|less|kam|thori|chhoti|choti|کم)") },
  { category: "Damaged packaging", problem: words("leak(?:ed|ing|age)?|spill(?:ed|t)?|damaged|torn|crushed|phat[aie]|toot[aie]|gir[aie] hu[aie]|پھٹ[ایے]|ٹوٹ[ایے]"), needs: words("pack(?:ing|aging|age|et)?|box|parcel|bag|deliver(?:y|ed)|container|dabba|پیکنگ|پارسل|ڈبہ|پیکٹ") },
  { category: "Cleanliness", problem: words("dirty|unclean|filthy|smelly|stinking|gand[aie]|gandagi|badbu|گند[ایے]|گندگی|بدبو"), phrase: words("(?:not|wasn'?t|isn'?t) (?:\\p{L}+ )?clean|sa+f (?:nahi+n?|nai|nhi)|صاف نہیں"), unless: words("washroom|toilet|bathroom|gand[aie] (?:taste|zaiqa)|taste|zaiqa") },
  { category: "Washroom cleanliness", problem: words("dirty|unclean|filthy|smelly|gand[aie]|badbu|گند[ایے]|بدبو"), needs: words("washroom|toilet|bathroom|واش ?روم|باتھ ?روم") },
  { category: "Noise", problem: words("noisy|too loud|shor|loud music|شور") },
  { category: "Air conditioning", phrase: words("(?:a\\.?c\\.?|air ?condition(?:er|ing)|اے سی)(?: \\p{L}+){0,3} (?:not working|off|band|kharab|nahi+n? (?:chal|tha)|بند|خراب)|(?:too|bohat|bahut|boht) (?:hot|garmi) (?:inside|andar|thi)") },
  { category: "Refund delay", phrase: words("refund(?: \\p{L}+){0,4} (?:not|nahi+n?|nai|nhi|late|pending)|(?:no|not|nahi+n?) refund") },
];

const PRAISE = words("amazing|excellent|great|good|perfect|awesome|love(?:d|ly)?|delicious|tasty|best|fresh|friendly|nice|wonderful|zabardast|bohat acha|ach+[aie]|umda|behtareen|mazedar|mazay?dar|kamal|maza aya|theek|thik|شاندار|بہترین|اچھ[ایے]|مزیدار|زبردست|لذیذ");
const DISPLEASED = words("bad|worst|worse|terrible|horrible|awful|poor|pathetic|disappoint(?:ed|ing|ment)?|disgusting|waste|never (?:coming|again)|not (?:\\p{L}+ )?(?:good|great|happy|satisfied|worth)|unhappy|average|mediocre|bakwas|bekar|kharab|bur[aie]|ganda|ach+[aie] (?:nahi+n?|nai|nhi)|theek (?:nahi+n?|nai|nhi)|mayoos|fazool|برا|بر[یے]|خراب|بیکار|بکواس|مایوس|اچھ[ایے] نہیں|ٹھیک نہیں");
const MENTIONS_PROBLEM = words("problems?|issues?|complain(?:t|ts|ed)?|masla|maslay|shikaya?t|شکایت|مسئلہ");

const PRIORITY: Record<string, ComplaintPriority> = {
  "Food safety concern": "CRITICAL", "Allergy-related concern": "CRITICAL", "Undercooked food": "HIGH", "Food freshness": "HIGH",
  "Staff behaviour": "HIGH", "Incorrect bill": "HIGH",
};
const ORDER: ComplaintPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export function suggestPriority(categories: string[], rating: number): ComplaintPriority {
  const base: ComplaintPriority = rating <= 1 ? "HIGH" : rating <= 3 ? "MEDIUM" : "LOW";
  return categories.map((c) => PRIORITY[c] ?? "LOW").reduce((top, p) => (ORDER.indexOf(p) > ORDER.indexOf(top) ? p : top), base);
}

/** Lower case, one kind of Urdu letter for each sound, and "coooold" as "cold". */
export const normalizeReview = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[’`]/g, "'")
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Each separate statement, so praise for one thing never hides a problem with another. */
const clausesOf = (text: string) =>
  text
    .split(/[.!?,;\n۔،؛؟]+|(?<![\p{L}])(?:but|however|although|though|except|lekin|lekn|likin|magar|mgr|par|and|aur|or phir|phir|و|اور|لیکن|مگر|پر)(?![\p{L}])/u)
    .map((clause) => clause.trim())
    .filter(Boolean);

/** Whether the words at `index` are denied: "wasn't cold", "thanda nahi tha". */
function denied(clause: string, index: number, length: number) {
  if (SHOULD.test(clause)) return false;
  const before = clause.slice(0, index).trim().split(" ").slice(-3).join(" ");
  const after = clause.slice(index + length).trim().split(" ").slice(0, 2).join(" ");
  return (NOT_BEFORE.test(before) && !words("not only").test(before)) || NOT_AFTER.test(after);
}

function problemsIn(clause: string): string[] {
  const found = RULES.filter((rule) => {
    if (rule.needs && !rule.needs.test(clause)) return false;
    if (rule.unless?.test(clause)) return false;
    if (rule.phrase?.test(clause)) return true;
    const hit = rule.problem?.exec(clause);
    return !!hit && !denied(clause, hit.index, hit[0].length);
  }).map((rule) => rule.category);
  // "Cold food" is the same problem as its delivery version.
  return found.includes("Food temperature") ? found.filter((c) => c !== "Cold food") : found;
}

function lowestPart(facts: ReviewFacts): { category: string; score: number } | null {
  const parts = [
    { score: facts.food, category: "Incorrect taste" },
    { score: facts.service, category: "Slow service" },
    { score: facts.ambience, category: "Cleanliness" },
    { score: facts.value, category: "Other complaints" },
  ].flatMap(({ score, category }) => (score ? [{ score, category }] : []));
  return parts.sort((a, b) => a.score - b.score)[0] ?? null;
}

const TITLES: Record<string, string> = { "Other complaints": "Low rating" };

export interface CheckOptions {
  /** Ratings up to this one always count as a complaint. 0 turns the rule off. */
  lowRating: number;
  readText: boolean;
  categories?: string[];
}

const KNOWN = COMPLAINT_CATEGORY_GROUPS.flatMap((group) => group.items);

/** Decides from the rating, the scores and the words alone. Costs nothing and always works. */
export function checkReview(facts: ReviewFacts, options: CheckOptions): ReviewCheck {
  const allowed = options.categories ?? KNOWN;
  const text = options.readText ? normalizeReview(facts.text) : "";
  const clauses = clausesOf(text);
  const found = [...new Set(clauses.flatMap((clause) => (NO_PROBLEM.test(clause) ? [] : problemsIn(clause))))].filter((c) => allowed.includes(c));
  const low = facts.rating <= options.lowRating;
  const weakest = lowestPart(facts);

  const result = (verdict: Verdict, method: CheckMethod, confidence: number, categories: string[]): ReviewCheck => ({
    verdict, method, confidence, categories, dish: null,
    priority: suggestPriority(categories, facts.rating),
    title: categories.length ? categories.slice(0, 2).map((c) => TITLES[c] ?? c).join(" and ") : "Guest review",
    summary: facts.text.trim().slice(0, 500),
  });

  if (found.length) return result("COMPLAINT", "LOCAL", low ? 95 : 85, found);
  if (low) {
    const guess = weakest && weakest.score <= 2 && allowed.includes(weakest.category) ? weakest.category : "Other complaints";
    return result("COMPLAINT", "RATING", 80, [allowed.includes(guess) ? guess : allowed[0]]);
  }
  const unhappy = clauses.some((clause) => {
    if (NO_PROBLEM.test(clause)) return false;
    const hit = DISPLEASED.exec(clause);
    if (hit && !denied(clause, hit.index, hit[0].length)) return true;
    const problem = MENTIONS_PROBLEM.exec(clause);
    return !!problem && !denied(clause, problem.index, problem[0].length);
  });
  if (unhappy) return result("UNSURE", "LOCAL", 50, []);
  if (weakest && weakest.score <= 2) return result("UNSURE", "RATING", 45, allowed.includes(weakest.category) ? [weakest.category] : []);
  if (facts.rating <= 3 && facts.wouldRecommend === false) return result("UNSURE", "RATING", 40, []);
  // Words were written, but none of them were understood.
  if (facts.rating <= 3 && text && !PRAISE.test(text)) return result("UNSURE", "LOCAL", 30, []);
  return result("NORMAL", "LOCAL", 85, []);
}

/** Gemini's answer never overrules a clear local finding; a disagreement goes to a manager. */
export function combineChecks(local: ReviewCheck, ai: ReviewCheck | null): ReviewCheck {
  if (!ai) return local;
  const categories = [...new Set([...local.categories, ...ai.categories])].slice(0, 5);
  if (local.verdict === "COMPLAINT") {
    // A complaint opened only for its low rating gains the category Gemini found.
    const kept = local.method === "RATING" && ai.categories.length ? ai.categories : local.categories.length ? categories : ai.categories;
    if (ai.verdict === "NORMAL" && local.method === "LOCAL") return { ...local, verdict: "UNSURE", confidence: 50 };
    return ai.verdict === "COMPLAINT" ? { ...ai, categories: kept, confidence: Math.max(local.confidence, ai.confidence) } : local;
  }
  if (ai.verdict === "COMPLAINT" && ai.categories.length && ai.confidence >= 70) return ai;
  if (ai.verdict === "NORMAL" && local.verdict === "UNSURE" && ai.confidence >= 80) return ai;
  return ai.verdict === "NORMAL" ? local : { ...ai, verdict: "UNSURE" };
}

/** The one ordered dish the guest named, or null when none or several fit. */
export function dishNamed<T extends { name: string }>(text: string, dishes: T[]): T | null {
  const said = ` ${normalizeReview(text).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const plain = (name: string) => normalizeReview(name).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const whole = dishes.filter((d) => plain(d.name) && said.includes(` ${plain(d.name)} `));
  const hits = whole.length ? whole : dishes.filter((d) => plain(d.name).split(" ").some((word) => word.length > 2 && (said.includes(` ${word} `) || said.includes(` ${word}s `))));
  return new Set(hits.map((d) => d.name)).size === 1 ? hits[0] : null;
}

/** Removes anything that could identify a person before text leaves the restaurant. */
export function redact(text: string, names: (string | null | undefined)[] = []): string {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const people = names.flatMap((name) => (name ?? "").split(/\s+/)).filter((part) => part.length > 2);
  let clean = text
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\b(?:ORD|CMP|RCP|DLV|BKG|CUS|INV)-[\w-]+/gi, "[reference]")
    .replace(/(?:\+|00)?\d[\d\s().-]{6,}\d/g, "[number]")
    .replace(/(?:my name is|i am|this is|mera naam|میرا نام)\s+[\p{L}]+(?:\s+[A-Z][\p{L}]+)?/giu, "[name]");
  for (const part of people) clean = clean.replace(new RegExp(`(?<![\\p{L}])${escape(part)}(?![\\p{L}])`, "giu"), "[name]");
  return clean.slice(0, 1500);
}
