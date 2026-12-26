import { NextRequest, NextResponse } from "next/server";
import { handleApiError, UnauthorizedError } from "@/lib/errors";
import { auth } from "@/lib/auth";
import { credentialSchema } from "@/lib/validations/employee";
import { changeOwnCredentials } from "@/services/credential.service";

export async function POST(request: NextRequest) {
  try {
    const userId = (await auth())?.user?.id;
    if (!userId) throw new UnauthorizedError();
    const secrets = credentialSchema.pick({ pin: true, password: true }).parse(await request.json());
    await changeOwnCredentials(userId, secrets);
    return NextResponse.json({ changed: true });
  } catch (error) {
    return handleApiError(error);
  }
}
