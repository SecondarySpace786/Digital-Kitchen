import net from "node:net";
import { redirect } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { isPinAuthMode } from "@/lib/auth-mode";
import { AppError, ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";

export interface OptionalDatabaseWorkspace {
  id: string;
  slug: string;
  name: string;
}

/**
 * Checks quickly whether PostgreSQL is reachable before issuing a query so
 * PIN-mode pages never stall or crash when no database server is running.
 */
async function canReachDatabaseTcp(timeoutMs = 350): Promise<boolean> {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) return false;

  try {
    const parsed = new URL(dbUrl);
    if (parsed.searchParams.get("host")?.startsWith("/")) {
      return true;
    }
    const host = parsed.hostname || "127.0.0.1";
    const port =
      Number(parsed.port) ||
      (parsed.protocol.startsWith("http") ? 443 : 5432);

    return await new Promise<boolean>((resolve) => {
      const socket = net.connect({ host, port });
      socket.setTimeout(timeoutMs);
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("timeout", () => {
        socket.destroy();
        resolve(false);
      });
      socket.once("error", () => {
        socket.destroy();
        resolve(false);
      });
    });
  } catch {
    return false;
  }
}

/**
 * Looks up an existing active restaurant workspace if PostgreSQL happens to be online.
 * Strictly read-only: never inserts fake records and returns null if DB is unavailable or empty.
 */
export async function resolveOptionalDatabaseWorkspace(): Promise<OptionalDatabaseWorkspace | null> {
  const reachable = await canReachDatabaseTcp();
  if (!reachable) {
    return null;
  }

  try {
    return await prisma.restaurant.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, slug: true, name: true },
    });
  } catch {
    return null;
  }
}

/**
 * Retrieves the authenticated session for Server Components and redirects to /login if unauthenticated.
 */
export async function requireSessionForPage(): Promise<TenantSession> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  return {
    userId: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "Staff Member",
    role: session.user.role,
    authMode: session.user.authMode ?? "traditional",
    restaurantId: session.user.restaurantId ?? null,
    restaurantSlug: session.user.restaurantSlug ?? null,
    restaurantName: session.user.restaurantName ?? null,
  };
}

/**
 * Ensures the current page request has a valid workspace session.
 * In temporary PIN mode, allows access even when no database or registered restaurant exists.
 */
export async function requireTenantPageSession(
  allowedRoles?: UserRole[]
): Promise<TenantSession> {
  const session = await requireSessionForPage();
  const pinMode = isPinAuthMode();

  if (!pinMode && session.role === "SUPER_ADMIN") {
    redirect("/admin");
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    redirect("/dashboard?error=forbidden");
  }

  if (session.restaurantId && session.restaurantSlug) {
    return session;
  }

  if (!pinMode) {
    redirect("/register");
  }

  const workspace = await resolveOptionalDatabaseWorkspace();
  return {
    ...session,
    restaurantId: workspace?.id ?? null,
    restaurantSlug: workspace?.slug ?? null,
    restaurantName:
      workspace?.name ?? session.restaurantName ?? "Smart Restaurant OS",
  };
}

/**
 * Ensures the current page request belongs to a platform Super Admin.
 */
export async function requireSuperAdminPageSession(): Promise<TenantSession> {
  const session = await requireSessionForPage();
  if (session.role !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }
  return session;
}

/**
 * Enforces authentication and strict tenant isolation inside API Route Handlers.
 */
export async function requireTenantApiSession(
  allowedRoles?: UserRole[]
): Promise<TenantSession & { restaurantId: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new UnauthorizedError();
  }

  if (allowedRoles && !allowedRoles.includes(session.user.role)) {
    throw new ForbiddenError();
  }

  let restaurantId = session.user.restaurantId ?? null;
  let restaurantSlug = session.user.restaurantSlug ?? null;
  let restaurantName = session.user.restaurantName ?? null;

  if (!restaurantId && isPinAuthMode()) {
    const workspace = await resolveOptionalDatabaseWorkspace();
    if (!workspace) {
      throw new AppError(
        "No active database restaurant workspace available. Start PostgreSQL and configure a restaurant workspace to save changes.",
        503,
        "WORKSPACE_UNAVAILABLE"
      );
    }
    restaurantId = workspace.id;
    restaurantSlug = workspace.slug;
    restaurantName = workspace.name;
  }

  if (!restaurantId) {
    throw new ForbiddenError(
      "No restaurant workspace associated with this account."
    );
  }

  return {
    userId: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "",
    role: session.user.role,
    authMode: session.user.authMode ?? "traditional",
    restaurantId,
    restaurantSlug,
    restaurantName,
  };
}

/**
 * Enforces Super Admin access inside API Route Handlers.
 */
export async function requireSuperAdminApiSession(): Promise<TenantSession> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new UnauthorizedError();
  }
  if (session.user.role !== "SUPER_ADMIN") {
    throw new ForbiddenError("Super Admin access required.");
  }
  return {
    userId: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "",
    role: session.user.role,
    authMode: session.user.authMode ?? "traditional",
    restaurantId: null,
    restaurantSlug: null,
    restaurantName: null,
  };
}
