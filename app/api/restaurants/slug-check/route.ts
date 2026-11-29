import { connection, NextRequest, NextResponse } from "next/server";
import { isPinAuthMode } from "@/lib/auth-mode";
import { handleApiError } from "@/lib/errors";
import { isRestaurantSlugAvailable } from "@/services/restaurant.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    if (isPinAuthMode()) {
      return NextResponse.json(
        {
          error: {
            code: "REGISTRATION_DISABLED",
            message:
              "Restaurant slug checks are disabled while PIN login mode is active.",
          },
        },
        { status: 403 }
      );
    }

    const slug = request.nextUrl.searchParams.get("slug") ?? "";
    const result = await isRestaurantSlugAvailable(slug);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
