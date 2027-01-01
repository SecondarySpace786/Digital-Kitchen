import "server-only";
import { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { estimateCost, imagePrice } from "@/lib/marketing/pricing";
import { checkLimits } from "@/lib/marketing/limits";
import type { TokenUsage } from "@/lib/marketing/gemini/gateway";
import { prisma } from "@/lib/prisma";
import { startOfZonedDay } from "@/lib/timezone";
import type { MarketingActor } from "./context";

export type RequestKind = "image" | "caption" | "auto_post" | "transform" | "review_check" | "assistant" | "assistant_explain";
const PENDING_IMAGE_WINDOW_MS = 4 * 60_000;

async function periods(restaurantId: string) {
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const today = startOfZonedDay(new Date(), timezone);
  const { day } = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: timezone, day: "numeric" }).formatToParts(today).map((p) => [p.type, p.value]),
  );
  return { today, month: startOfZonedDay(new Date(), timezone, 1 - Number(day)) };
}

async function totals(db: Prisma.TransactionClient, restaurantId: string, since: Date) {
  const rows = await db.marketingUsage.groupBy({
    by: ["kind", "status"],
    where: { restaurantId, createdAt: { gte: since } },
    _count: true,
    _sum: { images: true, estimatedCostUsd: true },
  });
  const count = (match: (row: (typeof rows)[number]) => boolean) => rows.filter(match).reduce((n, row) => n + row._count, 0);
  return {
    images: count((r) => r.kind === "image" && r.status !== "FAILED"),
    captions: count((r) => r.kind !== "image" && r.status !== "FAILED"),
    successful: count((r) => r.status === "SUCCESS"),
    failed: count((r) => r.status === "FAILED"),
    costUsd: rows.reduce((sum, row) => sum + Number(row._sum.estimatedCostUsd ?? 0), 0),
  };
}

/** Records a request before it is sent, enforcing app limits and blocking repeats. */
export async function reserveRequest(
  actor: MarketingActor,
  input: { requestId: string; kind: RequestKind; model: string; simulated: boolean },
) {
  const { restaurantId } = actor;
  const { today, month } = await periods(restaurantId);
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${restaurantId}))`;
      const settings = await tx.marketingSettings.findUniqueOrThrow({ where: { restaurantId } });
      const isImage = input.kind === "image";
      if (isImage) {
        const running = await tx.marketingUsage.count({
          where: { restaurantId, kind: "image", status: "PENDING", createdAt: { gte: new Date(Date.now() - PENDING_IMAGE_WINDOW_MS) } },
        });
        if (running) throw new AppError("An image is already being generated. Wait for it to finish.", 409, "DUPLICATE_REQUEST");
      }
      const cost = isImage && !input.simulated ? imagePrice(input.model) : 0;
      const [day, monthly] = [await totals(tx, restaurantId, today), await totals(tx, restaurantId, month)];
      checkLimits({
        isImage,
        imagesToday: day.images,
        captionsToday: day.captions,
        spentThisMonthUsd: monthly.costUsd,
        nextCostUsd: cost ?? 0,
        dailyImageLimit: settings.dailyImageLimit,
        dailyTextLimit: settings.dailyTextLimit,
        monthlySpendLimitUsd: Number(settings.monthlySpendLimitUsd),
      });
      return tx.marketingUsage.create({
        data: { ...input, restaurantId, status: "PENDING", estimatedCostUsd: cost, createdByName: actor.name },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("This request was already sent.", 409, "DUPLICATE_REQUEST");
    }
    throw error;
  }
}

export async function completeRequest(
  id: string,
  result: { usage: TokenUsage; images: number; model: string; simulated: boolean },
) {
  const cost = result.simulated ? 0 : estimateCost(result.model, { ...result.usage, images: result.images });
  await prisma.marketingUsage.update({
    where: { id },
    data: { status: "SUCCESS", model: result.model, ...result.usage, images: result.images, estimatedCostUsd: cost },
  });
  return cost;
}

export async function failRequest(id: string, errorCode: string) {
  await prisma.marketingUsage.update({ where: { id }, data: { status: "FAILED", errorCode, estimatedCostUsd: 0 } });
}

export async function getUsage(restaurantId: string) {
  const { today, month } = await periods(restaurantId);
  const [day, monthly, history, settings] = await Promise.all([
    totals(prisma, restaurantId, today),
    totals(prisma, restaurantId, month),
    prisma.marketingUsage.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.marketingSettings.findUniqueOrThrow({ where: { restaurantId } }),
  ]);
  return {
    today: day,
    month: monthly,
    limits: {
      dailyImageLimit: settings.dailyImageLimit,
      dailyTextLimit: settings.dailyTextLimit,
      monthlySpendLimitUsd: Number(settings.monthlySpendLimitUsd),
    },
    history: history.map((row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      model: row.model,
      errorCode: row.errorCode,
      simulated: row.simulated,
      createdByName: row.createdByName,
      createdAt: row.createdAt,
      costUsd: row.estimatedCostUsd === null ? null : Number(row.estimatedCostUsd),
    })),
  };
}
