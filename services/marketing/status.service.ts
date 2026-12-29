import "server-only";
import { Prisma } from "@prisma/client";
import { classifyGeminiError } from "@/lib/marketing/gemini/errors";
import { affectsStatus, buildStatus, recordCheck, type Capability, type Checks } from "@/lib/marketing/status";
import type { MarketingStatus } from "@/lib/marketing/studio";
import { prisma } from "@/lib/prisma";
import { marketingContext } from "./context";

export async function getStatus(restaurantId: string): Promise<MarketingStatus> {
  const { config, simulated, settings, imagesEnabled } = await marketingContext(restaurantId);
  const { apiKey, imageModel, textModel } = config;
  return buildStatus({ apiKey: Boolean(apiKey), simulated, imagesEnabled, imageModel, textModel, checks: settings.checks as Checks });
}

/** Remembers the latest outcome of a capability; this is all the status is built from. */
export async function noteOutcome(restaurantId: string, capability: Capability, model: string, error?: unknown, usedModel?: string) {
  const code = error ? classifyGeminiError(error).code : undefined;
  if (code && !affectsStatus(code)) return;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${restaurantId}))`;
    const { checks } = await tx.marketingSettings.findUniqueOrThrow({ where: { restaurantId } });
    const next = recordCheck(checks as Checks, capability, { ok: !code, code, model, usedModel, at: new Date().toISOString() });
    await tx.marketingSettings.update({ where: { restaurantId }, data: { checks: next as unknown as Prisma.InputJsonValue } });
  });
}

/** Free metadata call: proves the key works and the configured models exist, not that they can generate. */
export async function testConnection(restaurantId: string) {
  const { config, gateway, imagesEnabled } = await marketingContext(restaurantId);
  try {
    const provider = gateway();
    const models = await provider.listModels();
    await noteOutcome(restaurantId, "connection", "connection");
    const missing = [
      ["image", config.imageModel],
      ["text", config.textModel],
    ] as const;
    for (const [capability, model] of missing) {
      if (!models.includes(model) && (capability === "text" || imagesEnabled)) {
        await noteOutcome(restaurantId, capability, model, { status: 404, message: "model not found" });
      }
    }
    return {
      imageModels: models.filter((name) => /image|nano-banana/.test(name)),
      textModels: models.filter((name) => /^gemini-\d.*(flash|pro|carbon)/.test(name) && !/image|tts|live|transcribe|translate/.test(name)),
      imageModelListed: models.includes(config.imageModel),
      textModelListed: models.includes(config.textModel),
    };
  } catch (error) {
    await noteOutcome(restaurantId, "connection", "connection", error);
    throw error;
  }
}
