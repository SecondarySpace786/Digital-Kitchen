import { connection, NextRequest, NextResponse } from "next/server";
import { requireBackupOwner } from "@/lib/backup/http";
import { handleApiError } from "@/lib/errors";
import { saveSchedule } from "@/services/backup.service";

export async function PUT(request: NextRequest) {
  await connection();
  try {
    const session = await requireBackupOwner();
    const schedule = await saveSchedule(session.restaurantId, session.userId, await request.json());
    return NextResponse.json({ schedule });
  } catch (error) {
    return handleApiError(error);
  }
}
