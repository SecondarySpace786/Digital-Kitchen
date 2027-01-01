import { connection, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRoleLandingRoute } from "@/lib/rbac";

export async function GET() {
  await connection();
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  const role = session.user.role;
  return NextResponse.json({
    authenticated: true,
    userId: session.user.id,
    name: session.user.name,
    role,
    restaurantSlug: session.user.restaurantSlug ?? null,
    landingRoute: getRoleLandingRoute(role),
  });
}
