import "server-only";
import type { Ask } from "@/lib/ai/ask";
import type { AnswerPart } from "@/lib/ai/answer";
import { prisma } from "@/lib/prisma";
import { pick, SAY } from "@/lib/ai/phrases";
import { topicOf, type TopicId } from "@/lib/ai/topics";
import { can } from "@/lib/access";
import type { Asking, Tool } from "../context";
import { briefing } from "./briefing";
import { help, hours, myWork, page } from "./general";
import { branches } from "./branches";
import { complaints, lookup, offers, reviews } from "./guests";
import { kitchen, liveOrders, oneOrder, requests } from "./orders";
import { deliveries, onDuty, riders, team } from "./people";
import { named, sheetAnswer } from "./sheet";
import { availability, balances, cheapest, expiring, ingredient, lowStock, reorder, servings } from "./stock";
import { bookings, links, tables } from "./tables";

/** Answers that come from the live state instead of a report. */
const LIVE: Partial<Record<TopicId, Tool>> = {
  liveOrders, order: oneOrder, tables, links, onDuty, team, riders, deliveries, complaints, reviews, bookings, requests, lowStock, expiring, reorder, servings, ingredient, cheapest, supplierBalances: balances, availability, kitchen, offers, lookup, hours, briefing, branches, myWork, page, help,
};

/** "Biryani sales" is about one dish. When no dish has that name, the answer says that it covers everything. */
async function salesOf(asking: Asking, ask: Ask, subject: string): Promise<AnswerPart> {
  const dishes = can(asking.actor, ...topicOf("dishes").any) ? await prisma.menuItem.findMany({ where: { restaurantId: asking.actor.restaurantId }, select: { name: true } }) : [];
  if (named(dishes, subject, (d) => d.name).length) return sheetAnswer(asking, { ...ask, topic: "dishes" });
  const answer = await sheetAnswer(asking, { ...ask, subject: undefined });
  return { ...answer, notices: [{ tone: "info", text: pick(asking.language, `No dish matches "${subject}", so this covers all sales.`, `"${subject}" naam ki koi dish nahi mili, is liye yeh tamam sales hain.`, `"${subject}" نام کی کوئی ڈش نہیں ملی، اس لیے یہ تمام فروخت ہے۔`) }, ...(answer.notices ?? [])] };
}

/** The only way to an answer. Permission is checked here on every question, whoever worked out the topic. */
export async function runTool(asking: Asking, ask: Ask): Promise<AnswerPart> {
  const topic = topicOf(ask.topic);
  if (!can(asking.actor, ...topic.any)) return { text: SAY.noRight(asking.language, topic.name[asking.language]), origin: "app" };
  if (ask.topic === "sales" && ask.subject && !ask.focus && !ask.versus) return salesOf(asking, ask, ask.subject);
  return topic.sheet ? sheetAnswer(asking, ask) : LIVE[ask.topic]!(asking, ask);
}
