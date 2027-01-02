import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError, handleApiError } from "@/lib/errors";
import { requireApiPermission, requireTenantApiSession } from "@/lib/tenant";
import { createHubCode, removeHub, revokeDevice } from "@/services/local-hub/identity.service";
import { decideOperation } from "@/services/local-hub/operations.service";
import { outageSettingsSchema, saveOutageSettings } from "@/services/local-hub/outage.service";
import { connectionFor, hubOverview } from "@/services/local-hub/overview.service";

const reason = z.string().trim().min(3, "Say why.").max(300);
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hub_code") }),
  z.object({ action: z.literal("remove_hub") }),
  z.object({ action: z.literal("revoke_device"), deviceId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("outage"), settings: outageSettingsSchema }),
  z.object({ action: z.literal("decide"), id: z.uuid(), decision: z.union([z.object({ sale: z.object({ prices: z.enum(["AS_SOLD", "CURRENT"]), extra: z.enum(["RETURNED", "TIP"]).default("RETURNED"), reason }) }), z.object({ discard: reason }), z.object({ accept: z.literal(true) })]) }),
]);

/** `?view=connect` is for any signed-in device; the rest is for whoever manages the restaurant's settings. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    if (request.nextUrl.searchParams.get("view") === "connect") return NextResponse.json(await connectionFor(await requireTenantApiSession()), { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json(await hubOverview(await requireApiPermission("settings.manage")));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const manager = await requireApiPermission("settings.manage");
    if (manager.previewLabel) throw new AppError("A preview cannot change anything.", 403, "PREVIEW_READ_ONLY");
    const input = actionSchema.parse(await request.json());
    switch (input.action) {
      case "hub_code": return NextResponse.json(await createHubCode(manager));
      case "remove_hub": await removeHub(manager); break;
      case "revoke_device": await revokeDevice(manager, input.deviceId); break;
      case "outage": await saveOutageSettings(manager, input.settings); break;
      case "decide": return NextResponse.json(await decideOperation(manager, input.id, input.decision));
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
