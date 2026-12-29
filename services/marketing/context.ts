import "server-only";
import { getGeminiConfig } from "@/lib/marketing/gemini/config";
import { createGeminiGateway, type GeminiGateway } from "@/lib/marketing/gemini/gateway";
import { createSimulatedGateway, type Simulation } from "@/lib/marketing/gemini/simulated";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { prisma } from "@/lib/prisma";

export interface MarketingActor {
  restaurantId: string;
  name: string;
}

export const getSettings = (restaurantId: string) =>
  prisma.marketingSettings.upsert({ where: { restaurantId }, create: { restaurantId }, update: {} });

/** Demo workspaces always get the simulated provider, so they never spend credits. */
export async function marketingContext(restaurantId: string) {
  const config = getGeminiConfig();
  const [simulated, settings] = await Promise.all([isDemoRestaurant(restaurantId), getSettings(restaurantId)]);
  const gateway = (): GeminiGateway =>
    simulated ? createSimulatedGateway(settings.simulation as Simulation | null) : createGeminiGateway(config.apiKey);
  // A simulated image costs nothing, so demo workspaces keep the feature.
  return { config, simulated, settings, gateway, imagesEnabled: simulated || config.imagesEnabled };
}
