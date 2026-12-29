import "server-only";
import { Prisma } from "@prisma/client";
import { connection, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/errors";
import { GeminiError } from "@/lib/marketing/gemini/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import type { MarketingActor } from "./context";

const missingTable = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021";

/** Shared sign-in check and error shape for every Marketing Studio API. */
export async function marketingRoute(handler: (actor: MarketingActor) => Promise<unknown>) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await handler({ restaurantId: session.restaurantId, name: session.name });
    return NextResponse.json(body);
  } catch (error) {
    if (error instanceof GeminiError) return handleApiError(new AppError(error.message, error.status, error.code));
    if (missingTable(error)) {
      return handleApiError(
        new AppError("Marketing tables are missing. Apply prisma/phase05_marketing.sql to the database.", 503, "SETUP_REQUIRED"),
      );
    }
    return handleApiError(error);
  }
}
