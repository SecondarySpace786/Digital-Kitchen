import "server-only";
import type { Prisma } from "@prisma/client";
import type { Answer } from "@/lib/ai/answer";
import { SAY } from "@/lib/ai/phrases";
import { redactSecrets } from "@/lib/ai/safety";
import { readAiSettings } from "@/lib/ai/settings";
import { topicOf, TOPICS, type TopicId } from "@/lib/ai/topics";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { Actor } from "@/services/inventory/context";
import { draftsOf } from "./actions.service";
import { assistantReady, requireAssistantTables } from "./ready";

const PAGE = 30;

/** A previewed role or a shared development PIN is nobody's own account, so nothing is saved for it. */
export const keepsHistory = async (actor: Actor) => !actor.previewLabel && actor.userId !== PIN_DEV_USER_ID && (await assistantReady());
/** Every read and change goes through this: one person, one restaurant. */
const own = (actor: Actor) => ({ restaurantId: actor.restaurantId, userId: actor.userId });
const titleOf = (question: string) => question.replace(/\s+/g, " ").trim().slice(0, 60) || "Conversation";

export async function listConversations(actor: Actor, search = "") {
  if (!(await keepsHistory(actor))) return { saved: false, conversations: [] };
  const contains = { contains: search, mode: "insensitive" as const };
  const conversations = await prisma.aiConversation.findMany({
    where: { ...own(actor), ...(search && { OR: [{ title: contains }, { messages: { some: { question: contains } } }] }) },
    orderBy: { updatedAt: "desc" }, take: PAGE, select: { id: true, title: true, updatedAt: true },
  });
  return { saved: true, conversations };
}

async function find(actor: Actor, id: string) {
  const conversation = (await keepsHistory(actor)) ? await prisma.aiConversation.findFirst({ where: { id, ...own(actor) } }) : null;
  if (!conversation) throw new NotFoundError("This conversation no longer exists.");
  return conversation;
}

/** Saved answers are checked against today's permissions, because a role can change after the answer was given. */
function stillAllowed(actor: Actor, topic: string | null, answer: Answer): Answer {
  if (!topic || !(topic in TOPICS) || can(actor, ...topicOf(topic as TopicId).any)) return answer;
  return { language: answer.language, origin: "app", text: SAY.noRight(answer.language, topicOf(topic as TopicId).name[answer.language]) };
}

export async function openConversation(actor: Actor, id: string) {
  const conversation = await find(actor, id);
  const rows = (await prisma.aiMessage.findMany({ where: { conversationId: id }, orderBy: { createdAt: "desc" }, take: 100 })).reverse();
  const drafts = await draftsOf(actor, rows.flatMap((r) => (r.answer as unknown as Answer).draft?.id ?? []));
  return {
    id, title: conversation.title,
    messages: rows.map((row) => {
      const answer = stillAllowed(actor, row.topic, row.answer as unknown as Answer);
      return { id: row.id, question: row.question, at: row.createdAt, answer: answer.draft ? { ...answer, draft: drafts.get(answer.draft.id) } : answer };
    }),
  };
}

/** Saves a question with its answer. Codes drawn as pictures are left out, because they can be drawn again. */
export async function remember(actor: Actor, input: { conversationId?: string; replaces?: string; question: string; answer: Answer; durationMs: number }) {
  const question = redactSecrets(input.question);
  const { qr, ...answer } = input.answer;
  const stored = { ...answer, ...(qr && { qr: qr.map((q) => ({ ...q, image: "" })) }) } as unknown as Prisma.InputJsonValue;
  const known = input.conversationId ? await prisma.aiConversation.findFirst({ where: { id: input.conversationId, ...own(actor) }, select: { id: true } }) : null;
  const message = { question, answer: stored, topic: answer.ask?.topic ?? null, origin: answer.origin, durationMs: Math.round(input.durationMs) };
  if (known) {
    const replaced = input.replaces ? await prisma.aiMessage.updateMany({ where: { id: input.replaces, conversationId: known.id }, data: message }) : null;
    if (replaced?.count) return { conversationId: known.id, messageId: input.replaces! };
    const [saved] = await prisma.$transaction([prisma.aiMessage.create({ data: { ...message, conversationId: known.id }, select: { id: true } }), prisma.aiConversation.update({ where: { id: known.id }, data: { updatedAt: new Date() } })]);
    return { conversationId: known.id, messageId: saved.id };
  }
  const created = await prisma.aiConversation.create({ data: { ...own(actor), title: titleOf(question), messages: { create: message } }, select: { id: true, messages: { select: { id: true } } } });
  return { conversationId: created.id, messageId: created.messages[0].id };
}

export async function renameConversation(actor: Actor, id: string, title: string) {
  await find(actor, id);
  await prisma.aiConversation.updateMany({ where: { id, ...own(actor) }, data: { title: titleOf(redactSecrets(title)) } });
}

export async function deleteConversations(actor: Actor, id?: string) {
  if (!(await keepsHistory(actor))) return { deleted: 0 };
  return { deleted: (await prisma.aiConversation.deleteMany({ where: { ...(id && { id }), ...own(actor) } })).count };
}

const DAY = 86_400_000;

/** Removes conversations older than each restaurant allows, and prepared actions that are long over. */
export async function clearOldConversations(now = new Date()) {
  if (!(await assistantReady())) return null;
  const rows = await prisma.aiSettings.findMany({ select: { restaurantId: true, settings: true } });
  const fallback = readAiSettings(null).retentionDays;
  const before = (days: number) => new Date(now.getTime() - days * DAY);
  const special = rows.map((r) => ({ id: r.restaurantId, days: readAiSettings(r.settings).retentionDays })).filter((r) => r.days !== fallback);
  const removed = await Promise.all([
    prisma.aiConversation.deleteMany({ where: { restaurantId: { notIn: special.map((r) => r.id) }, updatedAt: { lt: before(fallback) } } }),
    ...special.map((r) => prisma.aiConversation.deleteMany({ where: { restaurantId: r.id, updatedAt: { lt: before(r.days) } } })),
  ]);
  const actions = await prisma.aiAction.deleteMany({ where: { createdAt: { lt: before(365) } } });
  return { conversations: removed.reduce((sum, r) => sum + r.count, 0), actions: actions.count };
}

/** For the person who manages the restaurant: removes everybody's conversations without showing them. */
export async function deleteAllForRestaurant({ restaurantId, userId }: Actor) {
  await requireAssistantTables();
  const { count } = await prisma.aiConversation.deleteMany({ where: { restaurantId } });
  await recordStaffActivitySafe(prisma, { restaurantId, userId, action: "Deleted all assistant conversations", entityType: "AiConversation", metadata: { count } });
  return { deleted: count };
}

/** Used when a login passes to someone else, so the next person does not inherit private conversations. */
export async function forgetPerson(userId: string) {
  if (await assistantReady()) await prisma.aiConversation.deleteMany({ where: { userId } });
}
