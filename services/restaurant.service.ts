import "server-only";
import bcrypt from "bcryptjs";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { createOrganization } from "@/services/organization/setup.service";
import { guardSharedSettings } from "@/services/organization/settings.service";
import { claimAddress, isAddressFree } from "@/services/seo/address.service";
import { isReserved } from "@/lib/seo/addresses";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import type { RegisterRestaurantInput } from "@/lib/validations/auth";
import type { UpdateSettingsInput } from "@/lib/validations/restaurant";

const DEFAULT_KITCHEN_STATIONS = [
  { name: "Main Kitchen", code: "MAIN", color: "#f97316", sortOrder: 1 },
  { name: "Grill & Roast", code: "GRILL", color: "#ef4444", sortOrder: 2 },
  { name: "Bar & Beverages", code: "BAR", color: "#0ea5e9", sortOrder: 3 },
];

/**
 * Registers a new restaurant tenant and provisions its owner account and default stations atomically.
 */
export async function registerRestaurantTenant(input: RegisterRestaurantInput) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const baseSlug = slugify(input.restaurantSlug || input.restaurantName);

  if (!baseSlug || baseSlug.length < 2) {
    throw new ConflictError("Please provide a valid restaurant slug or name.");
  }

  const [existingUser, existingRestaurant] = await Promise.all([
    prisma.user.findUnique({ where: { email: normalizedEmail } }),
    prisma.restaurant.findUnique({ where: { slug: baseSlug } }),
  ]);

  if (existingUser) {
    throw new ConflictError("An account with this email already exists.", {
      email: ["This email is already registered."],
    });
  }

  if (existingRestaurant) {
    throw new ConflictError(
      `The restaurant URL slug "${baseSlug}" is already taken.`,
      {
        restaurantSlug: ["This restaurant URL slug is already in use."],
      }
    );
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const created = await prisma.$transaction(async (tx) => {
    await claimAddress(tx, baseSlug);
    const restaurant = await tx.restaurant.create({
      data: {
        name: input.restaurantName.trim(),
        slug: baseSlug,
        email: normalizedEmail,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        currency: input.currency,
        timezone: input.timezone,
        subscriptionTier: "STARTER",
        subscriptionStatus: "TRIAL",
        isActive: true,
      },
    });

    const owner = await tx.user.create({
      data: {
        name: input.ownerName.trim(),
        email: normalizedEmail,
        passwordHash,
        role: "OWNER",
        phone: input.phone?.trim() || null,
        restaurantId: restaurant.id,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
      },
    });

    await createOrganization(tx, restaurant, owner.id);

    await tx.kitchenStation.createMany({
      data: DEFAULT_KITCHEN_STATIONS.map((station) => ({
        ...station,
        restaurantId: restaurant.id,
      })),
    });

    await tx.staffActivityLog.create({
      data: {
        restaurantId: restaurant.id,
        userId: owner.id,
        action: "Registered restaurant workspace",
        entityType: "Restaurant",
        entityId: restaurant.id,
        metadata: {
          slug: restaurant.slug,
          currency: restaurant.currency,
        },
      },
    });

    return { restaurant, owner };
  });

  return created;
}

/**
 * Checks if a candidate restaurant slug is available.
 */
export async function isRestaurantSlugAvailable(rawSlug: string) {
  const slug = slugify(rawSlug);
  if (slug.length < 2) {
    return { slug, available: false };
  }
  return { slug, available: !isReserved(slug) && (await isAddressFree(slug)) };
}

/**
 * Fetches full settings for the authenticated restaurant tenant.
 */
export async function getRestaurantSettings(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      _count: {
        select: {
          tables: true,
          users: true,
          menuItems: true,
          orders: true,
        },
      },
    },
  });
  if (!restaurant) {
    throw new NotFoundError("Restaurant workspace not found.");
  }
  return {
    ...restaurant,
    taxRate: Number(restaurant.taxRate),
    serviceChargeRate: Number(restaurant.serviceChargeRate),
  };
}

/**
 * Updates branding, Wi-Fi, currency, and tax configuration for a tenant.
 */
export async function updateRestaurantSettings(
  restaurantId: string,
  userId: string,
  input: UpdateSettingsInput
) {
  const updated = await prisma.$transaction(async (tx) => {
    await guardSharedSettings(tx, restaurantId, { taxRate: input.taxRate, serviceChargeRate: input.serviceChargeRate, openingTime: input.openingTime || null, closingTime: input.closingTime || null, openingDays: input.openingDays || null });
    const restaurant = await tx.restaurant.update({
      where: { id: restaurantId },
      data: {
        name: input.name,
        description: input.description || null,
        phone: input.phone || null,
        email: input.email || null,
        address: input.address || null,
        logoUrl: input.logoUrl || null,
        coverImageUrl: input.coverImageUrl || null,
        ...(input.guestGuideImages !== undefined
          ? { guestGuideImages: input.guestGuideImages }
          : {}),
        currency: input.currency,
        timezone: input.timezone,
        openingTime: input.openingTime || null,
        closingTime: input.closingTime || null,
        openingDays: input.openingDays || null,
        wifiSsid: input.wifiSsid || null,
        wifiPassword: input.wifiPassword || null,
        taxRate: input.taxRate,
        serviceChargeRate: input.serviceChargeRate,
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: "Updated restaurant settings & Wi-Fi configuration",
      entityType: "Restaurant",
      entityId: restaurantId,
    });

    return restaurant;
  });

  return {
    ...updated,
    taxRate: Number(updated.taxRate),
    serviceChargeRate: Number(updated.serviceChargeRate),
  };
}
