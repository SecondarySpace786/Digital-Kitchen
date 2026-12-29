import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { navBadges } from "@/services/navigation.service";

export async function GET() {
  await connection();
  try {
    return NextResponse.json({ badges: await navBadges(await requireTenantApiSession()) });
  } catch (error) {
    return handleApiError(error);
  }
}
