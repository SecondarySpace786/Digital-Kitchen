import { connection, NextRequest, NextResponse } from "next/server";
import { requireBackupOwner } from "@/lib/backup/http";
import { handleApiError } from "@/lib/errors";
import { listStaffAwaitingReinvite, reinviteSchema, reinviteStaff } from "@/services/restore.service";

export async function GET() {
  await connection();
  try {
    const session = await requireBackupOwner();
    return NextResponse.json({ staff: await listStaffAwaitingReinvite(session.restaurantId) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireBackupOwner();
    await reinviteStaff(session, reinviteSchema.parse(await request.json()));
    return NextResponse.json({ invited: true });
  } catch (error) {
    return handleApiError(error);
  }
}
