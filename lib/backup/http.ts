import "server-only";
import { logError } from "@/lib/log";
import { AppError, ForbiddenError } from "@/lib/errors";
import { isPinAuthMode } from "@/lib/auth-mode";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import type { Progress } from "@/lib/backup/database";

/**
 * Backups hold the whole business, so the session token alone is not trusted:
 * the account must still be an active owner of this workspace.
 */
export async function requireBackupOwner() {
  const session = await requireTenantApiSession(["OWNER"]);
  if (!isPinAuthMode()) {
    const owner = await prisma.user.findFirst({
      where: { id: session.userId, restaurantId: session.restaurantId, role: "OWNER", isActive: true },
      select: { id: true },
    });
    if (!owner) throw new ForbiddenError("Only the restaurant owner can manage backups.");
  }
  return session;
}

/** Streams real progress as newline-delimited JSON, ending with a result or an error. */
export function progressResponse(work: (progress: Progress) => Promise<unknown>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const send = (event: object) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The browser went away; the work still finishes or rolls back on its own.
          open = false;
        }
      };
      try {
        const result = await work((label, done, total) => send({ type: "progress", label, done, total }));
        send({ type: "result", result });
      } catch (error) {
        if (!(error instanceof AppError)) logError("BACKUP_OPERATION_FAILED", error);
        send({
          type: "error",
          message: error instanceof AppError ? error.message : "The operation failed. Nothing was changed.",
          details: error instanceof AppError ? error.details : null,
        });
      }
      if (open) controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
  });
}

export function fileResponse(bytes: Uint8Array | string, fileName: string, type: string) {
  const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  // Streamed so large files are not limited by the serverless response size.
  const stream = new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < data.length; offset += 1024 * 1024) {
        controller.enqueue(new Uint8Array(data.subarray(offset, offset + 1024 * 1024)));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
