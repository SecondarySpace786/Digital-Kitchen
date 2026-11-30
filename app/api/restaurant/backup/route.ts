import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  exportOrdersCsv,
  exportRestaurantBackup,
  getBackupSummary,
  restoreRestaurantBackup,
} from "@/services/backup.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const preview = request.nextUrl.searchParams.get("preview") === "true";
    const format = request.nextUrl.searchParams.get("format") ?? "json";

    if (preview) {
      const counts = await getBackupSummary(session.restaurantId);
      return NextResponse.json({ counts });
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const slug = session.restaurantSlug || "restaurant";

    if (format === "csv") {
      const csv = await exportOrdersCsv(session.restaurantId);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="tableos-orders-${slug}-${dateStamp}.csv"`,
        },
      });
    }

    const backup = await exportRestaurantBackup(session.restaurantId);
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="tableos-backup-${slug}-${dateStamp}.json"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const result = await restoreRestaurantBackup(
      session.restaurantId,
      session.userId,
      body
    );
    return NextResponse.json({ restored: true, ...result });
  } catch (error) {
    return handleApiError(error);
  }
}
