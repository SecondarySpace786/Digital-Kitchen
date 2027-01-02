import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { progressResponse, requireBackupOwner } from "@/lib/backup/http";
import { fileResponse } from "@/lib/file-response";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { createBackup, exportOrdersCsv, getBackupOverview, listBackups } from "@/services/backup.service";

export const maxDuration = 300;

const createSchema = z.object({
  format: z.enum(["zip", "json"]),
  includeFiles: z.boolean().default(true),
});

/** Workspace snapshot and history, or the orders CSV with `?format=csv`. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    if (request.nextUrl.searchParams.get("format") === "csv") {
      const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
      const { csv, fileName } = await exportOrdersCsv(session.restaurantId);
      return fileResponse(csv, fileName, "text/csv; charset=utf-8");
    }

    const session = await requireBackupOwner();
    const overview = await getBackupOverview(session.restaurantId);
    const history = overview.storage.kind ? await listBackups(session.restaurantId) : [];
    return NextResponse.json({ ...overview, history });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireBackupOwner();
    const input = createSchema.parse(await request.json());
    return progressResponse((onProgress) =>
      createBackup(session.restaurantId, { ...input, kind: "manual", userId: session.userId, onProgress })
    );
  } catch (error) {
    return handleApiError(error);
  }
}
