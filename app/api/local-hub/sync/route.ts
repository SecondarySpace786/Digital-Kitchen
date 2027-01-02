import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { syncSchema } from "@/lib/local-hub/cloud-protocol";
import { assertRateLimit } from "@/lib/rate-limit";
import { hubOf } from "@/services/local-hub/identity.service";
import { syncHub } from "@/services/local-hub/sync.service";

export const maxDuration = 60;

/** The one exchange between a Hub and the cloud. The Hub's own token decides which restaurant it is about. */
export async function POST(request: NextRequest) {
  await connection();
  try {
    const hub = await hubOf(request.headers.get("authorization"));
    assertRateLimit(`hub-sync:${hub.id}`, 120, 60_000);
    return NextResponse.json(await syncHub(hub, syncSchema.parse(await request.json())));
  } catch (error) {
    return handleApiError(error);
  }
}
