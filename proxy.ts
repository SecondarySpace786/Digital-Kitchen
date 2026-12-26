import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { PREVIEW_COOKIE } from "@/lib/preview";

const { auth } = NextAuth(authConfig);
const pageGuard = auth as unknown as (
  request: NextRequest,
  event: NextFetchEvent
) => Promise<Response>;

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/** A role preview may look at everything its role sees, and change nothing. */
function blockPreviewWrites(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const blocked =
    request.cookies.has(PREVIEW_COOKIE) &&
    !READS.has(request.method) &&
    pathname !== "/api/preview" &&
    !pathname.startsWith("/api/auth/");
  return blocked
    ? NextResponse.json(
        { error: { code: "PREVIEW_READ_ONLY", message: "Preview is read-only. Exit preview to make changes." } },
        { status: 403 }
      )
    : NextResponse.next();
}

export function proxy(request: NextRequest, event: NextFetchEvent) {
  return request.nextUrl.pathname.startsWith("/api/")
    ? blockPreviewWrites(request)
    : pageGuard(request, event);
}

/*
 * Page matchers skip prefetches: a prefetch still in flight during sign-out would
 * otherwise re-issue the session cookie. Pages check access themselves.
 * Matchers must be literals so Next can read them at build time.
 */
export const config = {
  matcher: [
    "/api/:path*",
    {
      source: "/",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/dashboard/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/kds/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/admin/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/login",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/register",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
