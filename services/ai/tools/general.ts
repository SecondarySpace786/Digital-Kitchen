import "server-only";
import { pick, SAY } from "@/lib/ai/phrases";
import { suggestionsFor } from "@/lib/ai/suggestions";
import { getRoleLandingRoute, ROLE_LABELS } from "@/lib/rbac";
import { canVisit } from "@/lib/access";
import { visibleNav } from "@/lib/navigation/items";
import { formatRestaurantTimings, isOpenNow } from "@/lib/restaurant-hours";
import { prisma } from "@/lib/prisma";
import { ownWork } from "@/services/staff-assistant.service";
import { basisOf, plainCard, tell, type Tool } from "../context";
import { named } from "./sheet";

export const help: Tool = async (asking) => ({
  text: pick(asking.language, "Hello! Ask me about your restaurant in English, Urdu or Roman Urdu. I read your own records, and I show where every figure comes from.", "Salam! Apne restaurant ke baare mein English, Urdu ya Roman Urdu mein poochein. Main aap ke apne record parhta hoon aur batata hoon ke har figure kahan se aaya.", "سلام! اپنے ریسٹورنٹ کے بارے میں انگریزی، اردو یا رومن اردو میں پوچھیں۔ میں آپ کے اپنے ریکارڈ پڑھتا ہوں اور بتاتا ہوں کہ ہر عدد کہاں سے آیا۔"),
  origin: "app", suggestions: suggestionsFor("/dashboard", asking.actor, asking.language),
});

export const hours: Tool = async (asking) => {
  const say = tell(asking);
  const info = await prisma.restaurant.findUniqueOrThrow({ where: { id: asking.actor.restaurantId }, select: { openingTime: true, closingTime: true, openingDays: true, timezone: true } });
  const open = isOpenNow(info, asking.now);
  return {
    text: [formatRestaurantTimings(info) ?? say("No opening hours are set.", "Khulne ke auqat set nahi.", "کھلنے کے اوقات سیٹ نہیں۔"), open === null ? "" : open ? say("Open now.", "Abhi khula hai.", "ابھی کھلا ہے۔") : say("Closed now.", "Abhi band hai.", "ابھی بند ہے۔")].filter(Boolean).join(" · "),
    basis: basisOf(asking), source: canVisit(asking.actor, "/dashboard/settings") ? { label: "Settings", href: "/dashboard/settings" } : undefined,
  };
};

/** The person's own queue, which everyone may see. */
export const myWork: Tool = async (asking) => {
  const { actor, language } = asking;
  const queues = await ownWork(actor);
  const waiting = queues.reduce((sum, q) => sum + Number(q.value), 0);
  const home = getRoleLandingRoute(actor.role);
  return {
    text: waiting ? pick(language, `${waiting} things are waiting for you.`, `${waiting} kaam aap ka intezar kar rahe hain.`, `${waiting} کام آپ کا انتظار کر رہے ہیں۔`) : pick(language, "Nothing is waiting for you right now.", "Abhi aap ke liye koi kaam pending nahi.", "اس وقت آپ کے لیے کوئی کام باقی نہیں۔"),
    cards: queues.map((q) => plainCard(q.label, q.label, Number(q.value), "Your own queue just now.")),
    source: canVisit(actor, home) ? { label: ROLE_LABELS[actor.role], href: home } : undefined, basis: basisOf(asking),
  };
};

/** Offers a link to a page this person may open. The page checks access again. */
export const page: Tool = async (asking, { subject }) => {
  const say = tell(asking);
  const entries = visibleNav(asking.actor);
  const wanted = (subject ?? "").toLowerCase();
  const found = entries.find((e) => e.label.toLowerCase() === wanted) ?? entries.find((e) => e.href === `/dashboard/${wanted}`) ?? named(entries, subject, (e) => e.label)[0] ?? named(entries, subject, (e) => e.keywords ?? "")[0];
  return found
    ? { text: say(`Here is the ${found.label} page.`, `Yeh raha ${found.label} ka page.`, `یہ رہا ${found.label} کا صفحہ۔`), origin: "app", source: { label: found.label, href: found.href } }
    : { text: SAY.noRight(asking.language, subject ?? ""), origin: "app" };
};
