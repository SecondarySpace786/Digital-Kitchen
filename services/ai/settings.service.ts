import "server-only";
import { readAiSettings, type AiSettingsData } from "@/lib/ai/settings";
import { ForbiddenError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { recordStaffActivitySafe } from "@/lib/activity";
import { topicOf, type TopicId } from "@/lib/ai/topics";
import type { Actor } from "@/services/inventory/context";
import { getStatus } from "@/services/marketing/status.service";
import { assistantReady, requireAssistantTables } from "./ready";

export async function settingsOf(restaurantId: string): Promise<AiSettingsData> {
  return readAiSettings((await assistantReady()) ? (await prisma.aiSettings.findUnique({ where: { restaurantId } }))?.settings : null);
}

/** The owner's switch. Checked on the server for every request, not only hidden on the page. */
export async function requireSwitchedOn(restaurantId: string) {
  const { aiAssistantEnabled } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { aiAssistantEnabled: true } });
  if (!aiAssistantEnabled) throw new ForbiddenError("The assistant is switched off for this restaurant.");
}

export async function saveSettings(actor: Actor, changes: Partial<AiSettingsData>) {
  await requireAssistantTables();
  const { restaurantId } = actor;
  const settings = readAiSettings({ ...(await settingsOf(restaurantId)), ...changes });
  await prisma.aiSettings.upsert({ where: { restaurantId }, create: { restaurantId, settings }, update: { settings } });
  await recordStaffActivitySafe(prisma, { restaurantId, userId: actor.userId, action: "Changed the AI assistant settings", entityType: "AiSettings", metadata: { changed: Object.keys(changes) } });
  return settings;
}

const DAY = 86_400_000;

/** How much the assistant was used. Counts only; nobody can read another person's questions here. */
export async function assistantUsage(restaurantId: string, now = new Date()) {
  const since = new Date(now.getTime() - 30 * DAY);
  const ready = await assistantReady();
  const [questions, topics, actions, calls, models, status] = await Promise.all([
    ready ? prisma.aiMessage.groupBy({ by: ["origin"], where: { conversation: { restaurantId }, createdAt: { gte: since } }, _count: true, _avg: { durationMs: true } }) : [],
    ready ? prisma.aiMessage.groupBy({ by: ["topic"], where: { conversation: { restaurantId }, createdAt: { gte: since }, topic: { not: null } }, _count: true, orderBy: { _count: { topic: "desc" } }, take: 6 }) : [],
    ready ? prisma.aiAction.groupBy({ by: ["status"], where: { restaurantId, createdAt: { gte: since } }, _count: true }) : [],
    prisma.marketingUsage.groupBy({ by: ["status", "simulated"], where: { restaurantId, kind: { startsWith: "assistant" }, createdAt: { gte: since } }, _count: true, _sum: { inputTokens: true, outputTokens: true, estimatedCostUsd: true } }).catch(() => []),
    prisma.marketingUsage.groupBy({ by: ["model"], where: { restaurantId, kind: { startsWith: "assistant" }, status: "SUCCESS", createdAt: { gte: since } }, _count: true }).catch(() => []),
    getStatus(restaurantId).catch(() => null),
  ]);
  const count = (state: string) => calls.filter((c) => c.status === state).reduce((sum, c) => sum + c._count, 0);
  const total = (key: "inputTokens" | "outputTokens") => calls.reduce((sum, c) => sum + (c._sum[key] ?? 0), 0);
  return {
    ready, days: 30,
    questions: questions.reduce((sum, q) => sum + q._count, 0),
    byOrigin: questions.map((q) => ({ origin: q.origin, count: q._count, averageMs: Math.round(q._avg.durationMs ?? 0) })),
    topics: topics.flatMap((t) => (t.topic && topicOf(t.topic as TopicId) ? [{ name: topicOf(t.topic as TopicId).name.en, count: t._count }] : [])),
    actions: actions.map((a) => ({ status: a.status, count: a._count })),
    gemini: { total: calls.reduce((sum, c) => sum + c._count, 0), successful: count("SUCCESS"), failed: count("FAILED"), inputTokens: total("inputTokens"), outputTokens: total("outputTokens"), costUsd: calls.reduce((sum, c) => sum + Number(c._sum.estimatedCostUsd ?? 0), 0), sample: calls.some((c) => c.simulated), models: models.map((m) => m.model) },
    status: status && { simulated: status.simulated, keyConfigured: status.apiKeyConfigured, connection: status.connection, text: status.text },
  };
}
export type AssistantUsage = Awaited<ReturnType<typeof assistantUsage>>;
