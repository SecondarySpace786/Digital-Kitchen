import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? [{ emit: "event", level: "error" }, "warn"]
        : ["error"],
  });

  if (process.env.NODE_ENV === "development") {
    (
      client as unknown as {
        $on: (event: "error", cb: (e: { message: string }) => void) => void;
      }
    ).$on("error", (e) => {
      if (
        e.message.includes("E57P01") ||
        e.message.includes("terminating connection due to administrator command")
      ) {
        console.warn("[PRISMA_POOL_RECONNECT] Idle pooled connection closed by PostgreSQL; Prisma will reconnect on next query.");
        return;
      }
      console.error("[PRISMA_ERROR]", e.message);
    });
  }

  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
