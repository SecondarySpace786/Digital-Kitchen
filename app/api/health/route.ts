import { logError } from "@/lib/log";
import { connection, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await connection();
  try {
    const started = performance.now();
    const [{ live }] = await prisma.$queryRaw<{ live: boolean }[]>`SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tableos_realtime') AS live`;
    return NextResponse.json({
      status: "ok", database: "connected", databaseMs: Math.round(performance.now() - started), liveUpdates: live ? "on" : "missing",
    });
  } catch (error) {
    logError("HEALTH_CHECK_ERROR", error);
    return NextResponse.json(
      { status: "error", database: "disconnected" },
      { status: 503 }
    );
  }
}
