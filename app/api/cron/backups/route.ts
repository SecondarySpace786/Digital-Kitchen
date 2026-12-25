import { createHash, timingSafeEqual } from "node:crypto";
import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError, UnauthorizedError } from "@/lib/errors";
import { runDueBackups } from "@/services/backup.service";

export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Called by Vercel Cron (or any scheduler) with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const secret = process.env.CRON_SECRET;
    const header = request.headers.get("authorization") ?? "";
    if (!secret || !timingSafeEqual(digest(header), digest(`Bearer ${secret}`))) {
      throw new UnauthorizedError();
    }
    const results = await runDueBackups();
    return NextResponse.json({
      ran: results.filter((r) => r.status === "ok" || r.status === "partial").length,
      failed: results.filter((r) => r.status === "failed").length,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
