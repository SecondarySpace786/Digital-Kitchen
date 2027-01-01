import { logError } from "@/lib/log";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 400,
    code = "BAD_REQUEST",
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super(message, 403, "FORBIDDEN");
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource already exists.", details?: unknown) {
    super(message, 409, "CONFLICT", details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found.") {
    super(message, 404, "NOT_FOUND");
  }
}

const NEXT_SIGNAL = /^(NEXT_|HANGING_PROMISE_REJECTION$|DYNAMIC_SERVER_USAGE$|BAILOUT_TO_CLIENT_SIDE_RENDERING$)/;

/** Redirects, not-found and prerender signals belong to Next.js and must reach it; they are not faults. */
function isNextSignal(error: unknown) {
  const digest = error && typeof error === "object" && "digest" in error ? error.digest : undefined;
  return typeof digest === "string" && NEXT_SIGNAL.test(digest);
}

/**
 * Converts known errors into a consistent JSON API error response.
 */
export function handleApiError(error: unknown) {
  if (isNextSignal(error)) throw error;

  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? null,
        },
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Please check the highlighted form fields.",
          details: error.flatten().fieldErrors,
        },
      },
      { status: 422 }
    );
  }

  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P1001" || error.code === "P1002"))
  ) {
    logError("DATABASE_UNAVAILABLE", error);
    return NextResponse.json(
      {
        error: {
          code: "DATABASE_UNAVAILABLE",
          message:
            process.env.NODE_ENV === "development"
              ? 'Database server is unreachable. Start PostgreSQL (or run "pnpm db:dev") and try again.'
              : "The service is not available right now. Please try again in a moment.",
        },
      },
      { status: 503 }
    );
  }

  // The database lacks a table or column this version uses.
  if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2021" || error.code === "P2022")) {
    logError("DATABASE_UPDATE_NEEDED", error);
    return NextResponse.json({ error: { code: "DATABASE_UPDATE_NEEDED", message: "This is not available right now. Please try again later." } }, { status: 503 });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return NextResponse.json(
      {
        error: {
          code: "CONFLICT",
          message: "A record with this value already exists.",
        },
      },
      { status: 409 }
    );
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  ) {
    logError("DATABASE_FOREIGN_KEY_VIOLATION", error);
    return NextResponse.json(
      {
        error: {
          code: "FOREIGN_KEY_VIOLATION",
          message:
            process.env.NODE_ENV === "development"
              ? `Foreign key constraint failed on field: ${String(error.meta?.field_name || "unknown")}`
              : "Referenced database record does not exist.",
        },
      },
      { status: 400 }
    );
  }

  logError("API_ERROR", error);
  const debugMessage =
    error instanceof Error ? error.message : "An unexpected server error occurred.";
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message:
          process.env.NODE_ENV === "development"
            ? debugMessage
            : "An unexpected server error occurred. Please try again.",
      },
    },
    { status: 500 }
  );
}
