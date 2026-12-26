import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { credentialSchema } from "@/lib/validations/employee";
import { activateAccount } from "@/services/credential.service";

const schema = credentialSchema.pick({ pin: true, password: true }).extend({ token: z.string().max(400) });

/** Public: the signed link is the proof of who is asking. */
export async function POST(request: NextRequest) {
  try {
    const { token, ...secrets } = schema.parse(await request.json());
    return NextResponse.json(await activateAccount(token, secrets));
  } catch (error) {
    return handleApiError(error);
  }
}
