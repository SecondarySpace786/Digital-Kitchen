import { connection, NextResponse } from "next/server";
import { accessKey } from "@/lib/access-key";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";

export async function GET() {
  await connection();
  try {
    return NextResponse.json({ key: accessKey(await requireTenantApiSession()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
