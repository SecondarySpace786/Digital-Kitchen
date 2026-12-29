import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { marketingRoute } from "@/services/marketing/route";
import { getStatus } from "@/services/marketing/status.service";

export async function GET() {
  return marketingRoute(async (session) => {
    const [restaurant, menuItems, combos] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          logoUrl: true,
          phone: true,
          address: true,
          currency: true,
          openingTime: true,
          closingTime: true,
          openingDays: true,
        },
      }),
      prisma.menuItem.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: [{ isFeatured: "desc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          description: true,
          basePrice: true,
          imageUrl: true,
          isAvailable: true,
          isFeatured: true,
          category: { select: { name: true } },
        },
      }),
      prisma.comboDeal.findMany({
        where: { restaurantId: session.restaurantId, isActive: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          description: true,
          imageUrl: true,
          comboPrice: true,
          originalPrice: true,
        },
      }),
    ]);

    if (!restaurant) throw new NotFoundError("Restaurant not found.");

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ??
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "https://digital-kitchen-mu.vercel.app");
    const orderUrl = `${baseUrl}/delivery/${restaurant.slug}`;
    const status = await getStatus(session.restaurantId);

    return {
      restaurant,
      orderUrl,
      status,
      menuItems: menuItems.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        basePrice: Number(m.basePrice),
        imageUrl: m.imageUrl,
        categoryName: m.category.name,
        isAvailable: m.isAvailable,
        isFeatured: m.isFeatured,
      })),
      combos: combos.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        imageUrl: c.imageUrl,
        comboPrice: Number(c.comboPrice),
        originalPrice: Number(c.originalPrice),
      })),
    };
  });
}
