import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import {
  listVisits,
  readVisitSettings,
  runVisitAction,
  saveVisitSettings,
  visitActionSchema,
  visitSettingsSchema,
} from "@/services/visit.service";

const VISIT_PERMISSIONS = ["orders.serve", "tables.manage", "reservations.manage"] as const;

export async function GET(request: NextRequest) {
  try {
    if (request.nextUrl.searchParams.has("settings")) {
      const session = await requireApiPermission("settings.manage");
      return NextResponse.json(await readVisitSettings(session.restaurantId));
    }
    const session = await requireApiPermission(...VISIT_PERMISSIONS);
    return NextResponse.json(await listVisits(session));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiPermission(...VISIT_PERMISSIONS);
    await runVisitAction(session, visitActionSchema.parse(await request.json()));
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    await saveVisitSettings(session, visitSettingsSchema.parse(await request.json()));
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
