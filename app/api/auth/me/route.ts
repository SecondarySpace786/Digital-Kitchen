import { connection, NextResponse } from "next/server";
import { landingOf } from "@/lib/access";
import { auth } from "@/lib/auth";
import { requireTenantApiSession } from "@/lib/tenant";

/** Where somebody starts after signing in. Organization roles and temporary assignments are only known to the database. */
export async function GET() {
  await connection();
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  const { role } = session.user;
  const seat = role === "SUPER_ADMIN" ? null : await requireTenantApiSession().catch(() => null);
  return NextResponse.json({
    authenticated: true,
    userId: session.user.id,
    name: session.user.name,
    role: seat?.role ?? role,
    restaurantSlug: seat?.restaurantSlug ?? session.user.restaurantSlug ?? null,
    landingRoute: landingOf(seat ?? { role }),
  });
}
