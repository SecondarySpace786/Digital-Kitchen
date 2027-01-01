import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  evaluateRestaurantSeoHealth,
  parseRestaurantSeoSettings,
} from "@/lib/seo/engine";

const patchSchema = z.object({
  publicProfileEnabled: z.boolean().optional(),
  allowIndexing: z.boolean().optional(),
  autoGenerate: z.boolean().optional(),
  customTitle: z.string().trim().max(70).optional(),
  customDescription: z.string().trim().max(170).optional(),
  cuisines: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  city: z.string().trim().max(60).optional(),
  area: z.string().trim().max(80).optional(),
  googleMapsUrl: z.string().trim().max(300).optional(),
  socialImageUrl: z.string().trim().max(300).optional(),
  instagramUrl: z.string().trim().max(200).optional(),
  facebookUrl: z.string().trim().max(200).optional(),
});

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("settings.manage");
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: {
        name: true,
        slug: true,
        description: true,
        address: true,
        phone: true,
        logoUrl: true,
        coverImageUrl: true,
        openingTime: true,
        closingTime: true,
        alertThresholds: true,
      },
    });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const seo = parseRestaurantSeoSettings(restaurant.alertThresholds);
    const health = evaluateRestaurantSeoHealth({ ...restaurant, seo });

    return NextResponse.json({
      restaurant: {
        name: restaurant.name,
        slug: restaurant.slug,
        description: restaurant.description,
        address: restaurant.address,
        phone: restaurant.phone,
        logoUrl: restaurant.logoUrl,
        coverImageUrl: restaurant.coverImageUrl,
      },
      seo,
      health,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = patchSchema.parse(await request.json());

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: {
        name: true,
        description: true,
        address: true,
        phone: true,
        logoUrl: true,
        coverImageUrl: true,
        openingTime: true,
        closingTime: true,
        alertThresholds: true,
      },
    });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const root =
      restaurant.alertThresholds &&
      typeof restaurant.alertThresholds === "object" &&
      !Array.isArray(restaurant.alertThresholds)
        ? { ...(restaurant.alertThresholds as Record<string, unknown>) }
        : {};

    const current = parseRestaurantSeoSettings(root);
    const next = { ...current, ...body };
    root.seo = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    const health = evaluateRestaurantSeoHealth({ ...restaurant, seo: next });
    return NextResponse.json({ seo: next, health });
  } catch (error) {
    return handleApiError(error);
  }
}
