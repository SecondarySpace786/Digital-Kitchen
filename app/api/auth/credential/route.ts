import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { assertSharedLimit } from "@/lib/rate-limit";
import { requireCredentialChange } from "@/lib/tenant";
import { credentialSchema } from "@/lib/validations/employee";
import { changeOwnCredentials } from "@/services/credential.service";

export async function POST(request: NextRequest) {
  try {
    const { userId, loginId } = await requireCredentialChange();
    await assertSharedLimit(`credential:${userId}`, 10, 10 * 60_000);
    const secrets = credentialSchema.pick({ pin: true, password: true }).parse(await request.json());
    await changeOwnCredentials(userId, loginId, secrets);
    return NextResponse.json({ changed: true });
  } catch (error) {
    return handleApiError(error);
  }
}
