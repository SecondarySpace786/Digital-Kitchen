import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { landingOf } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { BRANCH_COOKIE, writeChoice } from "@/lib/organization/branch";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { loadStaff } from "@/lib/viewer";
import { resolveSeat } from "@/services/organization/access.service";
import { switchableBranches } from "@/services/organization/switcher.service";

export const GET = route(async () => {
  await connection();
  const session = await requireTenantApiSession();
  const staff = await loadStaff(session.userId);
  return NextResponse.json({ current: session.restaurantId, branches: await switchableBranches(session, staff?.restaurant?.id ?? null) });
});

const YEAR_SECONDS = 365 * 24 * 3600;

/** Chooses the branch for new pages. Access is decided here again, and on every request after it. */
export const POST = route(async (request) => {
  const { branchId } = z.object({ branchId: z.string().min(1).max(40) }).parse(await request.json());
  const session = await requireTenantApiSession(undefined, { readOnlyMayPost: true });
  const staff = session.previewLabel ? null : await loadStaff(session.userId);
  const { seat, refused } = staff ? await resolveSeat(staff, branchId) : { seat: null, refused: true };
  if (!seat || refused || seat.restaurant.id !== branchId) throw new ForbiddenError("You cannot open this branch.");
  (await cookies()).set(BRANCH_COOKIE, writeChoice(session.userId, branchId), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: YEAR_SECONDS });
  return NextResponse.json({ href: landingOf({ role: seat.access.role, landing: seat.landing }), name: seat.restaurant.name });
});
