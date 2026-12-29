import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/services/marketing/context";
import { marketingRoute } from "@/services/marketing/route";
import { getUsage } from "@/services/marketing/usage.service";

const limits = z.object({
  dailyImageLimit: z.number().int().min(0).max(1000),
  dailyTextLimit: z.number().int().min(0).max(10_000),
  monthlySpendLimitUsd: z.number().min(0).max(10_000),
});

export async function GET() {
  return marketingRoute(async (actor) => {
    await getSettings(actor.restaurantId);
    return getUsage(actor.restaurantId);
  });
}

export async function PUT(request: NextRequest) {
  return marketingRoute(async (actor) => {
    const data = limits.parse(await request.json());
    await getSettings(actor.restaurantId);
    await prisma.marketingSettings.update({ where: { restaurantId: actor.restaurantId }, data });
    return data;
  });
}
