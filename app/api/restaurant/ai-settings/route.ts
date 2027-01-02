import { z } from "zod";
import { aiSettingsSchema } from "@/lib/ai/settings";
import { prisma } from "@/lib/prisma";
import { guardSharedSettings } from "@/services/organization/settings.service";
import { query, route } from "@/lib/route";
import { requireApiPermission, requireTenantApiSession } from "@/lib/tenant";
import { deleteAllForRestaurant, keepsHistory } from "@/services/ai/conversations.service";
import { geminiAvailable } from "@/services/ai/gemini.service";
import { assistantUsage, saveSettings, settingsOf } from "@/services/ai/settings.service";

const SWITCHES = { aiAssistantEnabled: true, aiMenuEnabled: true } as const;
const choices = z.object(Object.fromEntries(Object.entries(aiSettingsSchema.shape).map(([key, rule]) => [key, rule.unwrap()])) as { [K in keyof typeof aiSettingsSchema.shape]: ReturnType<(typeof aiSettingsSchema.shape)[K]["unwrap"]> }).partial();
const changes = z.object({ aiAssistantEnabled: z.boolean(), aiMenuEnabled: z.boolean() }).partial();

/** What the chat needs to know. `?view=manage` adds the settings and the usage counts for the person who manages them. */
export const GET = route(async (request) => {
  if (query(request).view === "manage") {
    const { restaurantId } = await requireApiPermission("settings.manage");
    const [settings, usage, switches] = await Promise.all([settingsOf(restaurantId), assistantUsage(restaurantId), prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: SWITCHES })]);
    return { ...switches, settings, usage };
  }
  const session = await requireTenantApiSession();
  const { restaurantId } = session;
  const [switches, settings, gemini, saved] = await Promise.all([prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: SWITCHES }), settingsOf(restaurantId), geminiAvailable(restaurantId), keepsHistory(session)]);
  return { ...switches, voice: settings.voice, language: settings.language, explains: settings.shareTotals && settings.dailyGemini > 0 && gemini, keepsHistory: saved && settings.retentionDays > 0 };
});

export const PATCH = route(async (request) => {
  const session = await requireApiPermission("settings.manage");
  const body = await request.json();
  const switches = changes.parse(body), assistant = choices.parse(body);
  const settings = Object.keys(assistant).length ? await saveSettings(session, assistant) : await settingsOf(session.restaurantId);
  const saved = await prisma.$transaction(async (tx) => {
    await guardSharedSettings(tx, session.restaurantId, switches);
    return tx.restaurant.update({ where: { id: session.restaurantId }, data: switches, select: SWITCHES });
  });
  return { ...saved, settings };
});

/** Clears every conversation of the restaurant. Nobody gets to read them first. */
export const DELETE = route(async () => deleteAllForRestaurant(await requireApiPermission("settings.manage")));
