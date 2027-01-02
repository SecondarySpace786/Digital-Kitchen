import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { certificateOf } from "@/services/local-hub/identity.service";

/** Over the cloud's own secure connection, so nobody on the Wi-Fi can swap it. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const hubId = z.uuid().parse(request.nextUrl.searchParams.get("hub"));
    return new NextResponse(await certificateOf(hubId), { headers: { "Content-Type": "application/x-x509-ca-cert", "Content-Disposition": 'attachment; filename="tableos-local-hub.crt"', "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
