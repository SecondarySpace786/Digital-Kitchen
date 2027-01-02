import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireBackupOwner } from "@/lib/backup/http";
import { fileResponse } from "@/lib/file-response";
import { handleApiError } from "@/lib/errors";
import { deleteBackup, downloadBackup } from "@/services/backup.service";

export const maxDuration = 120;

type Context = { params: Promise<{ id: string }> };

const downloadSchema = z.object({ password: z.string().min(8).max(200).optional() });

/** Download. A POST keeps the backup password out of URLs and logs. */
export async function POST(request: NextRequest, { params }: Context) {
  await connection();
  try {
    const session = await requireBackupOwner();
    const { id } = await params;
    const { password } = downloadSchema.parse(await request.json());
    const file = await downloadBackup(session.restaurantId, session.userId, id, password);
    return fileResponse(file.bytes, file.fileName, "application/octet-stream");
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  await connection();
  try {
    const session = await requireBackupOwner();
    const { id } = await params;
    await deleteBackup(session.restaurantId, session.userId, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
