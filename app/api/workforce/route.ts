import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { seesPay } from "@/lib/access";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  getWorkforceDashboardData,
  recordWorkforceLog,
} from "@/services/workforce.service";

const postSchema = z.object({
  entityType: z.enum(["Announcement", "Task", "Leave", "Payroll"]).default("Task"),
  action: z.string().trim().min(3).max(200),
});

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "ACCOUNTANT",
    ]);
    const data = await getWorkforceDashboardData(session.restaurantId, { pay: seesPay(session) });
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = postSchema.parse(body);
    await recordWorkforceLog({
      restaurantId: session.restaurantId,
      userId: session.userId,
      action: parsed.action,
      entityType: parsed.entityType,
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
