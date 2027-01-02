import "server-only";
import net from "node:net";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { isPinAuthMode, PIN_DEV_USER_ID } from "@/lib/auth-mode";
import { isLoginActive } from "@/services/login-session.service";
import { AppError, ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { canVisit, can, landingOf } from "@/lib/access";
import { BRANCH_COOKIE, BRANCH_HEADER, METHOD_HEADER, READ_METHODS, readChoice } from "@/lib/organization/branch";
import type { PermissionKey } from "@/lib/rbac";
import { resolveSeat } from "@/services/organization/access.service";
import { loadPreview, loadStaff, roleAccess } from "@/lib/viewer";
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
    ...roleAccess("OWNER"),
    userId: PIN_DEV_USER_ID,
    email: "guest@tableos.local",
    name: "Guest Mode",
    authMode: "pin",
    restaurantId: null,
    restaurantSlug: null,
    restaurantName: "Smart Restaurant OS",
  };
}

/** The branch this request is for. A browser tab names the branch it was drawn for; a page opened fresh uses the last choice. */
async function wantedBranch(userId: string) {
  const named = (await headers()).get(BRANCH_HEADER);
  if (named) return { id: named, named: true };
  return { id: readChoice((await cookies()).get(BRANCH_COOKIE)?.value, userId), named: false };
}

/**
 * The signed-in user with access read from the database.
 * Null when signed out, "revoked" when the account was removed or disabled, "elsewhere" when this tab's branch is closed to them now.
 */
const resolveViewer = cache(async (): Promise<TenantSession | null | "revoked" | "elsewhere"> => {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return null;

  const identity = {
    userId: user.id,
    email: user.email ?? "",
    name: user.name ?? "",
    authMode: user.authMode ?? "traditional",
    loginId: user.loginId,
    authAt: user.authAt,
  };

  if (user.id === PIN_DEV_USER_ID) {
    if (!isPinAuthMode()) return "revoked";
    return {
      ...roleAccess(user.role),
      ...identity,
      restaurantId: user.restaurantId ?? null,
      restaurantSlug: user.restaurantSlug ?? null,
      restaurantName: user.restaurantName ?? null,
    };
  }

  const [staff, loginActive] = await Promise.all([loadStaff(user.id), user.loginId ? isLoginActive(user.loginId) : true]);
  if (!staff) return "revoked";

  const { mustChangeCredential, sessionsRevokedAt } = staff;
  if (sessionsRevokedAt && (user.authAt ?? 0) < sessionsRevokedAt.getTime()) return "revoked";
  if (!loginActive) return "revoked";
  if (staff.access.role === "SUPER_ADMIN") {
    return { ...staff.access, ...identity, mustChangeCredential, restaurantId: staff.restaurant?.id ?? null, restaurantSlug: staff.restaurant?.slug ?? null, restaurantName: staff.restaurant?.name ?? null };
  }

  const wanted = await wantedBranch(user.id);
  const { seat, refused } = await resolveSeat(staff, wanted.id);
  // Carrying on in another branch would write this tab's work to the wrong place.
  if (refused && wanted.named) return "elsewhere";
  if (!seat) return "revoked";
  const { restaurant, access, ...place } = seat;
  const viewer: TenantSession = {
    ...access,
    ...identity,
    ...place,
    mustChangeCredential,
    restaurantId: restaurant.id,
    restaurantSlug: restaurant.slug,
    restaurantName: restaurant.name,
  };

  const preview = await loadPreview(viewer, restaurant.id);
  return preview
    ? { ...viewer, ...preview.access, userId: preview.userId, previewLabel: preview.label, org: [], landing: undefined, roleLabel: undefined }
    : viewer;
});

/**
 * Retrieves the authenticated session for Server Components and redirects to /login if unauthenticated.
 * When open-access (non-traditional) mode is active, returns a default owner session without requiring login.
 */
export async function requireSessionForPage(): Promise<TenantSession> {
  // auth() re-signs the session token with random values, so it cannot run while prerendering.
  await connection();
  const viewer = await resolveViewer();
  // Signing out first stops a stale cookie bouncing between /login and /dashboard.
  if (viewer === "revoked") redirect("/api/session/end");
  if (viewer === "elsewhere") redirect("/api/branches/home");
  if (viewer?.mustChangeCredential) redirect("/account/credential");
  if (viewer) return viewer;
  if (isPinAuthMode()) return getOpenAccessSession();
  redirect("/login");
}

/**
 * Enforces authentication and tenant workspace isolation inside Server Components & Pages.
 */
export async function requireTenantPageSession(): Promise<TenantSession> {
  const session = await requireSessionForPage();
  const pinMode = isPinAuthMode();

  if (!pinMode && session.role === "SUPER_ADMIN") {
    redirect("/admin");
  }

  if (!session.restaurantId) {
    if (pinMode) {
      const workspace = await resolveOptionalDatabaseWorkspace();
      if (workspace) {
        return {
          ...session,
          restaurantId: workspace.id,
          restaurantSlug: workspace.slug,
          restaurantName: workspace.name,
        };
      }
      return session;
    }
    redirect("/register");
  }

  return session;
}

/** A tenant page that only some roles may open. */
export async function requirePageAccess(href: string): Promise<TenantSession> {
  const session = await requireTenantPageSession();
  if (!canVisit(session, href)) {
    const landing = landingOf(session);
    // "/dashboard" is where sign-in sends everyone, so reaching it is not an error.
    redirect(href === "/dashboard" ? landing : `${landing}?error=forbidden`);
  }
  return session;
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
  allowedRoles?: UserRole[],
  /** For a POST that changes only the person's own account or view, or changes nothing. */
  { readOnlyMayPost = false } = {}
): Promise<TenantSession & { restaurantId: string }> {
  const viewer = await resolveViewer();
  const pinMode = isPinAuthMode();
  if (viewer === "elsewhere") {
    throw new AppError("You no longer have access to this branch. Reload the page to go on in your own branch.", 403, "BRANCH_CLOSED_TO_YOU");
  }

  if (viewer === "revoked" || (!viewer && !pinMode)) {
    throw new UnauthorizedError();
  }
  if (viewer?.mustChangeCredential) {
    throw new ForbiddenError("Change your sign-in details before continuing.");
  }
  const session = viewer ?? getOpenAccessSession();

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    throw new ForbiddenError();
  }
  // A request whose method is unknown counts as a change.
  if (session.readOnly && !readOnlyMayPost && !READ_METHODS.has((await headers()).get(METHOD_HEADER) ?? "")) {
    throw new ForbiddenError("Your role can look at everything here, but not change it.");
  }

  let { restaurantId, restaurantSlug, restaurantName } = session;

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

  return { ...session, restaurantId, restaurantSlug, restaurantName };
}

/** A tenant API that needs at least one of the given permissions. */
export async function requireApiPermission(...keys: PermissionKey[]) {
  const session = await requireTenantApiSession();
  if (!can(session, ...keys)) {
    throw new ForbiddenError();
  }
  return session;
}

/** Only somebody who was told to replace a temporary secret, on a login that is still valid. */
export async function requireCredentialChange() {
  const viewer = await resolveViewer();
  if (!viewer || viewer === "revoked" || viewer === "elsewhere") throw new UnauthorizedError();
  if (!viewer.mustChangeCredential) throw new ForbiddenError("Change your password under Account security.");
  return { userId: viewer.userId, loginId: viewer.loginId };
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
    ...roleAccess(session.user.role),
    userId: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "",
    authMode: session.user.authMode ?? "traditional",
    restaurantId: null,
    restaurantSlug: null,
    restaurantName: null,
  };
}
