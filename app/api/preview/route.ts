import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isOwner } from "@/lib/access";
import { ForbiddenError, handleApiError, NotFoundError } from "@/lib/errors";
import { PREVIEW_COOKIE } from "@/lib/preview";
import { getRoleLandingRoute } from "@/lib/rbac";
import { requireTenantApiSession } from "@/lib/tenant";
import { loadPreview } from "@/lib/viewer";

const schema = z.object({ target: z.string().regex(/^(role|user):\w+$/) });

/** Start previewing a role or employee. Only owners may, and the preview is read-only. */
export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession();
    if (session.previewLabel || !isOwner(session.role)) throw new ForbiddenError();

    const { target } = schema.parse(await request.json());
    const jar = await cookies();
    jar.set(PREVIEW_COOKIE, target, { httpOnly: true, sameSite: "lax", path: "/" });

    const preview = await loadPreview(session, session.restaurantId);
    if (!preview) {
      jar.delete(PREVIEW_COOKIE);
      throw new NotFoundError("That role or employee cannot be previewed.");
    }
    return NextResponse.json({ href: getRoleLandingRoute(preview.access.role) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  (await cookies()).delete(PREVIEW_COOKIE);
  return NextResponse.json({ href: "/dashboard/staff" });
}
