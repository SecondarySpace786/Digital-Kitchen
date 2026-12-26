import net from "node:net";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { isPinAuthMode, PIN_DEV_USER_ID } from "@/lib/auth-mode";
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
async function canReachDatabaseTcp(timeoutMs = 2500): Promise<boolean> {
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

function getOpenAccessSession(): TenantSession {
  return {
    userId: PIN_DEV_USER_ID,
    email: "guest@tableos.local",
    name: "Guest Mode",
    role: "OWNER",
    authMode: "pin",
    restaurantId: null,
    restaurantSlug: null,
    restaurantName: "Smart Restaurant OS",
  };
}

/**
 * Retrieves the authenticated session for Server Components and redirects to /login if unauthenticated.
 * When open-access (non-traditional) mode is active, returns a default owner session without requiring login.
 */
export async function requireSessionForPage(): Promise<TenantSession> {
  // auth() re-signs the session token with random values, so it cannot run while prerendering.
  await connection();
  const session = await auth();
  if (!session?.user?.id) {
    if (isPinAuthMode()) {
      return getOpenAccessSession();
    }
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
  const pinMode = isPinAuthMode();

  if (!session?.user?.id && !pinMode) {
    throw new UnauthorizedError();
  }

  const effectiveUser = session?.user?.id
    ? {
        id: session.user.id,
        email: session.user.email ?? "",
        name: session.user.name ?? "",
        role: session.user.role,
        authMode: session.user.authMode ?? "traditional",
        restaurantId: session.user.restaurantId ?? null,
        restaurantSlug: session.user.restaurantSlug ?? null,
        restaurantName: session.user.restaurantName ?? null,
      }
    : {
        id: PIN_DEV_USER_ID,
        email: "guest@tableos.local",
        name: "Guest Mode",
        role: "OWNER" as UserRole,
        authMode: "pin" as const,
        restaurantId: null,
        restaurantSlug: null,
        restaurantName: "Smart Restaurant OS",
      };

  if (allowedRoles && !allowedRoles.includes(effectiveUser.role)) {
    throw new ForbiddenError();
  }

  let restaurantId = effectiveUser.restaurantId;
  let restaurantSlug = effectiveUser.restaurantSlug;
  let restaurantName = effectiveUser.restaurantName;

  if (!restaurantId && pinMode) {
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
    userId: effectiveUser.id,
    email: effectiveUser.email,
    name: effectiveUser.name,
    role: effectiveUser.role,
    authMode: effectiveUser.authMode,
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
