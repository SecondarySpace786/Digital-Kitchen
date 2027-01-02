import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { pairHubSchema } from "@/lib/local-hub/cloud-protocol";
import { clientIp } from "@/lib/rate-limit";
import { pairHub } from "@/services/local-hub/identity.service";

/** Called by a new Hub with the code from Settings. */
export async function POST(request: NextRequest) {
  await connection();
  try {
    return NextResponse.json(await pairHub(pairHubSchema.parse(await request.json()), clientIp(request.headers), request.nextUrl.origin));
  } catch (error) {
    return handleApiError(error);
  }
}
