import { connection, NextRequest, NextResponse } from "next/server";
import { requireBackupOwner } from "@/lib/backup/http";
import { handleApiError } from "@/lib/errors";
import { saveUploadPart } from "@/services/restore.service";

/** One part of a backup file: `?uploadId=<32 hex>&index=<n>`, body is raw bytes. */
export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireBackupOwner();
    const query = request.nextUrl.searchParams;
    const data = new Uint8Array(await request.arrayBuffer());
    await saveUploadPart(session.restaurantId, query.get("uploadId") ?? "", Number(query.get("index")), data);
    return NextResponse.json({ received: data.length });
  } catch (error) {
    return handleApiError(error);
  }
}
