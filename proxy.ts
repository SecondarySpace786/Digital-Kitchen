import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { BRANCH_HEADER, METHOD_HEADER, READ_METHODS as READS } from "@/lib/organization/branch";
import { PREVIEW_COOKIE } from "@/lib/preview";
import { readPublicPath, type PublicPath } from "@/lib/seo/addresses";

const { auth } = NextAuth(authConfig);
const pageGuard = auth as unknown as (
  request: NextRequest,
  event: NextFetchEvent
) => Promise<Response>;

/**
 * Tells the handlers how they were called, which Next.js does not do, and which branch a download link belongs to.
 * Both values are set here, so a browser cannot choose the first one.
 */
function describe(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(METHOD_HEADER, request.method);
  const branch = request.nextUrl.searchParams.get("branch");
  if (branch && !headers.has(BRANCH_HEADER)) headers.set(BRANCH_HEADER, branch);
  return NextResponse.next({ request: { headers } });
}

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
    : describe(request);
}

const LOOKUP_LIMIT_MS = 2_000;
/** No page has this address, so Next.js answers with the "Page not found" screen and a real 404. */
const NOWHERE = "/page-not-found/restaurant";

/**
 * A page starts to be sent before its data is read, and by then its status is already 200. So unknown
 * restaurants and former addresses are answered here. When the database does not answer, the page decides.
 */
async function answerAddress(request: NextRequest, path: PublicPath) {
  try {
    const { findAddress } = await import("@/services/seo/address.service");
    const answer = await Promise.race([
      findAddress(path),
      new Promise<null>((resolve) => setTimeout(resolve, LOOKUP_LIMIT_MS, null)),
    ]);
    if (!answer || answer.kind === "found") return null;
    const url = request.nextUrl.clone();
    url.pathname = answer.kind === "moved" ? answer.path : NOWHERE;
    return path.api || answer.kind === "missing" ? NextResponse.rewrite(url) : NextResponse.redirect(url, 308);
  } catch (error) {
    console.error("[PUBLIC_ADDRESS]", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const path = readPublicPath(pathname);
  if (!path) return isApi ? blockPreviewWrites(request) : pageGuard(request, event);
  const blocked = isApi ? blockPreviewWrites(request) : null;
  if (blocked?.status === 403) return blocked;
  return (await answerAddress(request, path)) ?? blocked ?? NextResponse.next();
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
    {
      source: "/restaurants/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/branches/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/delivery/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/book/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/reviews/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/staff/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/r/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
