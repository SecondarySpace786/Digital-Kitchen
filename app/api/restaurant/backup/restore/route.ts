import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { progressResponse, requireBackupOwner } from "@/lib/backup/http";
import { handleApiError } from "@/lib/errors";
import { assertFreshLogin } from "@/lib/fresh-login";
import { previewRestore, restoreRequestSchema, runRestore } from "@/services/restore.service";

export const maxDuration = 300;

const actionSchema = z.object({ action: z.enum(["preview", "restore"]) });

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireBackupOwner();
    const body = await request.json();
    const { action } = actionSchema.parse(body);
    const input = restoreRequestSchema.parse(body);
    if (action === "restore") assertFreshLogin(session);
    if (action === "preview") return NextResponse.json(await previewRestore(session, input));
    return progressResponse((onProgress) => runRestore(session, input, onProgress));
  } catch (error) {
    return handleApiError(error);
  }
}
