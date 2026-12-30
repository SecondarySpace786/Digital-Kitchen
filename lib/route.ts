import "server-only";
import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";

/** Wraps an API handler: always runs per request, answers JSON, and turns errors into the standard shape. */
export function route<P = Record<string, never>>(work: (request: NextRequest, params: P) => Promise<unknown>) {
  return async (request: NextRequest, context: { params: Promise<P> }) => {
    await connection();
    try {
      const result = await work(request, await context.params);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return handleApiError(error);
    }
  };
}

export const query = (request: NextRequest) => Object.fromEntries([...request.nextUrl.searchParams].filter(([, v]) => v !== ""));
