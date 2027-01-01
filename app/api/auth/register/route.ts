import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { isPinAuthMode } from "@/lib/auth-mode";
import { handleApiError } from "@/lib/errors";
import { registerRestaurantSchema } from "@/lib/validations/auth";
import { registerRestaurantTenant } from "@/services/restaurant.service";

export async function POST(request: NextRequest) {
  try {
    if (isPinAuthMode()) {
      return NextResponse.json(
        {
          error: {
            code: "REGISTRATION_DISABLED",
            message:
              "Restaurant registration is temporarily disabled while PIN login mode is active.",
          },
        },
        { status: 403 }
      );
    }

    await assertSharedLimit(`register:${clientIp(request.headers)}`, 10, 60 * 60_000);
    const body = await request.json();
    const parsed = registerRestaurantSchema.parse(body);

    const { restaurant, owner } = await registerRestaurantTenant(parsed);

    return NextResponse.json(
      {
        message: "Restaurant workspace created successfully.",
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          slug: restaurant.slug,
          currency: restaurant.currency,
        },
        owner: {
          id: owner.id,
          name: owner.name,
          email: owner.email,
          role: owner.role,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
