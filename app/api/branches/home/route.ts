import { cookies } from "next/headers";
import { connection, NextRequest, NextResponse } from "next/server";
import { BRANCH_COOKIE } from "@/lib/organization/branch";

/** Forgets a branch that is closed to this person and opens their own, with a full page load. */
export async function GET(request: NextRequest) {
  await connection();
  (await cookies()).delete(BRANCH_COOKIE);
  return NextResponse.redirect(new URL("/dashboard", request.url));
}
