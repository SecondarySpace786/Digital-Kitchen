import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { assertCron } from "@/lib/cron";
import { runDueBackups } from "@/services/backup.service";

export const maxDuration = 300;

/** Called by Vercel Cron (or any scheduler) with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    assertCron(request.headers);
    const results = await runDueBackups();
    return NextResponse.json({
      ran: results.filter((r) => r.status === "ok" || r.status === "partial").length,
      failed: results.filter((r) => r.status === "failed").length,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
