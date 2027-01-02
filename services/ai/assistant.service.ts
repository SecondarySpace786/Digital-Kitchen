import "server-only";
import type { Answer, AnswerPart } from "@/lib/ai/answer";
import type { Ask } from "@/lib/ai/ask";
import { commandIn } from "@/lib/ai/commands";
import { factsOf } from "@/lib/ai/gemini";
import { branchesIn } from "@/lib/ai/branches";
import { detectLanguage, normalise, type Language } from "@/lib/ai/language";
import { pick, SAY } from "@/lib/ai/phrases";
import { containsPromptInjection, unverifiedNumbers } from "@/lib/ai/safety";
import type { AiSettingsData } from "@/lib/ai/settings";
import { topicOf } from "@/lib/ai/topics";
import { suggestionsFor } from "@/lib/ai/suggestions";
import { understand } from "@/lib/ai/understand";
import { AppError, ForbiddenError } from "@/lib/errors";
import { GeminiError } from "@/lib/marketing/gemini/errors";

import { organizationActor } from "@/services/organization/context";
import { profileOf } from "@/services/analytics/context";
import type { Actor } from "@/services/inventory/context";
import { prepare } from "./actions.service";
import type { Asking } from "./context";
import { explain, geminiAvailable, interpret } from "./gemini.service";
import { runTool } from "./tools";

export interface Question { question: string; previous?: Ask | null; path: string }

/** The organization, for somebody who may see more than one branch of it. */
async function organizationOf(actor: Actor) {
  if (!actor.org?.length || !actor.organizationId || actor.previewLabel) return undefined;
  const organization = await organizationActor(actor);
  return placesOf(organization).length > 1 ? organization : undefined;
}
const placesOf = (organization?: Asking["organization"]) => organization?.branches.filter((b) => organization.permissionsAt(b.id).length).map(({ id, name, city }) => ({ id, name, city })) ?? [];

async function askingOf(actor: Actor, settings: AiSettingsData, language: Language, origin: string): Promise<Asking> {
  const [profile, organization] = await Promise.all([profileOf(actor.restaurantId), organizationOf(actor)]);
  return { actor, profile, now: new Date(), language: settings.language === "auto" ? language : settings.language, origin, organization };
}

const finish = ({ language }: Asking, part: AnswerPart, ask?: Ask): Answer => ({ ...part, language, origin: part.origin ?? "records", ...(ask && { ask: { ...ask, language } }) });

/** A refusal or a missing table is an answer, not a crash. Anything else is logged and reported as an error. */
const calmly = (error: unknown): AnswerPart => {
  if (error instanceof AppError && (error.statusCode < 500 || error.statusCode === 503)) return { text: error.message, origin: "app" };
  throw error;
};

/**
 * Answers one question. The built-in rules come first and need no AI; Gemini is asked only when they do not understand,
 * and it can only choose a topic. Every figure is then read by the same permission-checked tools.
 */
export async function answerQuestion(actor: Actor, settings: AiSettingsData, { question, previous, path }: Question, origin: string, signal?: AbortSignal): Promise<Answer> {
  const asking = await askingOf(actor, settings, detectLanguage(question), origin);
  const { language, now, profile } = asking;
  const say = (en: string, roman: string, ur: string) => pick(language, en, roman, ur);
  if (containsPromptInjection(question)) return finish(asking, { text: SAY.refuse(language), origin: "app" });

  const command = commandIn(question);
  if (command) {
    if (!settings.actions) return finish(asking, { text: say("Preparing changes is switched off in the assistant settings.", "Assistant ki settings mein tabdeeliyan band hain.", "اسسٹنٹ کی سیٹنگز میں تبدیلیاں بند ہیں۔"), origin: "app" });
    return finish(asking, await prepare(asking, command).then((draft) => ({ text: say("I prepared this. Check it, change what you need, then confirm. Nothing is saved until you do.", "Maine yeh tayyar kiya hai. Dekh lein, zaroorat ho to badal lein, phir confirm karein. Is se pehle kuch save nahi hoga.", "میں نے یہ تیار کیا ہے۔ دیکھ لیں، ضرورت ہو تو بدل لیں، پھر کنفرم کریں۔ اس سے پہلے کچھ محفوظ نہیں ہوگا۔"), origin: "app" as const, draft }), calmly));
  }

  const ask = understand(question, { previous, now, timeZone: profile.timezone, language, places: placesOf(asking.organization) });
  if (ask) {
    if (ask.topic === "briefing" && !settings.briefings) return finish(asking, { text: say("Briefings are switched off in the assistant settings.", "Assistant ki settings mein briefing band hai.", "اسسٹنٹ کی سیٹنگز میں بریفنگ بند ہے۔"), origin: "app" });
    return finish(asking, await runTool(asking, ask).catch(calmly), ask);
  }

  const unclear: AnswerPart = { text: SAY.unclear(language), origin: "app", suggestions: suggestionsFor(path, actor, language) };
  if (!settings.geminiHelp || !(await geminiAvailable(actor.restaurantId))) return finish(asking, unclear);
  try {
    const { ask: guessed, simulated } = await interpret(asking, settings, question, signal);
    if (!guessed) return finish(asking, unclear);
    if (guessed.topic === "branches") guessed.branchIds = branchesIn(normalise(question), placesOf(asking.organization), true)?.ids;
    const part = await runTool(asking, guessed).catch(calmly);
    const note = { tone: "info" as const, text: say(`Gemini understood this as: ${topicOf(guessed.topic).name.en}. The figures come from your records.`, `Gemini ne ise yun samjha: ${topicOf(guessed.topic).name.roman}. Figures aap ke record se hain.`, `جیمنائی نے اسے یوں سمجھا: ${topicOf(guessed.topic).name.ur}۔ اعداد آپ کے ریکارڈ سے ہیں۔`) };
    return finish(asking, { ...part, origin: simulated ? "sample" : "records", notices: [...(part.notices ?? []), note] }, guessed);
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error("[AI_INTERPRET]", error instanceof GeminiError ? error.code : error);
    return finish(asking, { ...unclear, notices: [{ tone: "warning", text: say("Gemini could not help with this question just now. Everything read from your records still works.", "Gemini abhi is sawal mein madad nahi kar saka. Aap ke record se jawab phir bhi milte hain.", "جیمنائی ابھی اس سوال میں مدد نہیں کر سکا۔ آپ کے ریکارڈ سے جواب پھر بھی ملتے ہیں۔") }] });
  }
}

/** Lets Gemini comment on an answer. The figures are read again here, so nothing the browser sends is trusted or passed on. */
export async function explainAnswer(actor: Actor, settings: AiSettingsData, ask: Ask, origin: string, onText: (piece: string) => void, signal?: AbortSignal): Promise<Answer> {
  if (!settings.shareTotals) throw new ForbiddenError("The owner has not allowed Gemini to read totals.");
  const asking = await askingOf(actor, settings, ask.language, origin);
  const facts = factsOf(finish(asking, await runTool(asking, ask), ask));
  if (!/\d/.test(facts)) return finish(asking, { text: SAY.noData(asking.language, topicOf(ask.topic).name[asking.language]), origin: "app" });
  const { text, simulated } = await explain(asking, settings, facts, onText, signal);
  const odd = simulated ? [] : unverifiedNumbers(text, facts);
  return finish(asking, {
    text, origin: simulated ? "sample" : "gemini",
    notices: [{ tone: "info", text: pick(asking.language, "Written by Gemini from the totals above. Check important decisions yourself.", "Gemini ne upar diye gaye totals se likha hai. Ahem faislay khud check karein.", "جیمنائی نے اوپر دیے گئے ٹوٹلز سے لکھا ہے۔ اہم فیصلے خود چیک کریں۔") }, ...(odd.length ? [{ tone: "warning" as const, text: pick(asking.language, `These numbers are not in your report: ${odd.join(", ")}. Do not rely on them.`, `Yeh numbers aap ki report mein nahi: ${odd.join(", ")}. In par bharosa na karein.`, `یہ اعداد آپ کی رپورٹ میں نہیں: ${odd.join(", ")}۔ ان پر بھروسا نہ کریں۔`) }] : [])],
  });
}
