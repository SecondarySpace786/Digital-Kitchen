import { cookies } from "next/headers";
import { connection, NextRequest, NextResponse } from "next/server";
import { signOut } from "@/lib/auth";
import { PREVIEW_COOKIE } from "@/lib/preview";

/** Signs out with a full page load, so no in-flight request can restore the session. */
export async function GET(request: NextRequest) {
  await connection();
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  (await cookies()).delete(PREVIEW_COOKIE);
  await signOut({ redirectTo: "/login" });
}
