/** English, Urdu in its own script, or Urdu written with Latin letters. */
export const LANGUAGES = ["en", "ur", "roman"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", ur: "اردو", roman: "Roman Urdu" };

const URDU_LETTER = /[\u0600-\u06FF]/;
const ROMAN = new Set(
  ("aaj aj kal parson abhi kitna kitne kitni kitny kya kia hai hain he hen hui hua huwa hue huay thi tha thy thay ka ki ke ko ky se sy mein mai mera meri mere mujhe mujhy batao btao bata dikhao dikha dikhaye karo kro kon kaun konsa konsi kis sab sabse ziada zyada ziyada kam " +
   "aur wala wali waly bana banaya khatam saman samaan kharcha kharch munafa nuqsan bikri tankhwa shikayat grahak pichle pichly pichlay hafte haftay mahine maheene din raha rahi rahe par pe is us waqt kaise kaisi kesi kese muqabla muqably alag sirf banao bhejo chahiye nahi nahin wapas kyun kyu subah sham raat dopahar").split(" "),
);

/** One Urdu letter settles it. Otherwise two Roman Urdu words do, or one in a very short question. */
export function detectLanguage(text: string): Language {
  if (URDU_LETTER.test(text)) return "ur";
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const roman = words.filter((w) => ROMAN.has(w) && !(w === "is" || w === "he" || w === "par" || w === "the" || w === "din")).length;
  return roman >= 2 || (roman === 1 && words.length <= 5) ? "roman" : "en";
}

const DIGITS: Record<string, string> = Object.fromEntries([..."۰۱۲۳۴۵۶۷۸۹"].map((d, i) => [d, String(i)]).concat([..."٠١٢٣٤٥٦٧٨٩"].map((d, i) => [d, String(i)])));

/** Lower case, Latin digits, one form of each Urdu letter, and single spaces. Hyphens and slashes stay for codes and dates. */
export const normalise = (text: string) =>
  text.toLowerCase().normalize("NFKC")
    .replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d])
    .replace(/[\u064B-\u065F\u0670\u200B-\u200F]/g, "")
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[ۂە]/g, "ہ")
    .replace(/['’`]s\b/g, "").replace(/[^\p{L}\p{N}\s/:.\-+@]/gu, " ").replace(/\.(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();

/** True when one letter was added, left out, changed, or swapped with its neighbour. */
export function nearly(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (x: string, y: string) => a.slice(x.length) === b.slice(y.length);
  return rest(a.slice(0, i + 1), b.slice(0, i + 1)) || rest(a.slice(0, i + 1), b.slice(0, i)) || rest(a.slice(0, i), b.slice(0, i + 1)) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
