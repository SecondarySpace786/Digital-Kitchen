import { UserRole } from "@prisma/client";
import { cookies } from "next/headers";
import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { signIn } from "@/lib/auth";
import { createEntryToken, DEMO_RETURN_COOKIE, returnBinding, RETURN_HOURS } from "@/lib/demo/tokens";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { PREVIEW_COOKIE } from "@/lib/preview";
import { prisma } from "@/lib/prisma";
import { getRoleLandingRoute } from "@/lib/rbac";
import { createToken, readToken } from "@/lib/signed-token";
import { requireTenantApiSession } from "@/lib/tenant";
import { isLoginActive } from "@/services/login-session.service";
import { accountId, DEMO_ROLES, demoScope, workspaceOf } from "@/services/demo/workspace.service";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enter"), role: z.enum(UserRole).default("OWNER") }),
  z.object({ action: z.literal("return") }),
]);

/** The real owner who opened this demo in this browser, if their sign-in still stands. */
async function returningOwner(ownerId: string) {
  const [loginId, token] = ((await cookies()).get(DEMO_RETURN_COOKIE)?.value ?? "").split("~");
  const claim = token ? readToken(token) : null;
  if (!claim || claim.subject !== ownerId) return null;
  const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { id: true, passwordHash: true, isActive: true, role: true } });
  if (!owner?.isActive || owner.role !== "OWNER" || !claim.matches(returnBinding(owner.passwordHash, loginId))) return null;
  return (await isLoginActive(loginId)) ? owner : null;
}

async function switchTo(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, passwordHash: true } });
  await signIn("credentials", { loginType: "demo", token: createEntryToken(user), redirect: false });
  (await cookies()).delete(PREVIEW_COOKIE);
}

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession();
    const workspace = await workspaceOf(session.restaurantId);
    if (!workspace) return NextResponse.json({ inDemo: false });
    return NextResponse.json({ inDemo: true, role: session.role, roles: DEMO_ROLES, canReturn: !!(await returningOwner(workspace.ownerId)) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession();
    const body = schema.parse(await request.json());
    const current = await workspaceOf(session.restaurantId);
    const owner = current && (await returningOwner(current.ownerId));

    if (body.action === "return") {
      if (!owner) throw new ForbiddenError("Sign out and sign in with your own account to return.");
      await switchTo(owner.id);
      (await cookies()).delete(DEMO_RETURN_COOKIE);
      return NextResponse.json({ redirectTo: "/dashboard/settings" });
    }

    if (!DEMO_ROLES.includes(body.role)) throw new ForbiddenError("That role has no demo sign-in.");
    let workspace = current;
    if (workspace) {
      if (session.role !== "OWNER" && !owner) throw new ForbiddenError();
    } else {
      workspace = (await demoScope(session)).workspace;
      if (!workspace) throw new ForbiddenError("Create the demo workspace first.");
      if (!session.loginId) throw new ForbiddenError("Sign in again before entering the demo.");
      const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, select: { passwordHash: true } });
      const token = createToken(session.userId, Date.now() + RETURN_HOURS * 3_600_000, returnBinding(passwordHash, session.loginId));
      (await cookies()).set(DEMO_RETURN_COOKIE, `${session.loginId}~${token}`, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: RETURN_HOURS * 3600,
      });
    }
    await switchTo(accountId(workspace.restaurantId, body.role));
    return NextResponse.json({ redirectTo: getRoleLandingRoute(body.role) });
  } catch (error) {
    return handleApiError(error);
  }
}
