import "server-only";
import { Prisma } from "@prisma/client";
import type { Simulation } from "@/lib/marketing/gemini/simulated";
import { prisma } from "@/lib/prisma";
import type { Scenario } from "./scenarios";

/** Chooses how the simulated Gemini behaves and forgets earlier check results. */
const simulate = (restaurantId: string, simulation: Simulation | null) =>
  prisma.marketingSettings.upsert({
    where: { restaurantId },
    create: { restaurantId, simulation },
    update: { simulation, checks: {} as Prisma.InputJsonValue },
  });

const scenario = (id: string, label: string, expect: string, simulation: Simulation | null): Scenario => ({
  id, label, expect, href: "/dashboard/marketing", run: (env) => simulate(env.restaurantId, simulation),
});

export const MARKETING_SCENARIOS: Scenario[] = [
  scenario("ai-image-failure", "AI image generation fails", "The next simulated image fails; captions still work.", "image_failure"),
  scenario("ai-quota", "AI quota exceeded", "Every simulated request reports an exhausted quota.", "quota"),
  scenario("ai-billing", "AI billing required", "Simulated images ask for billing; captions still work.", "billing"),
  scenario("ai-healthy", "AI back to normal", "Simulated requests succeed again.", null),
];
