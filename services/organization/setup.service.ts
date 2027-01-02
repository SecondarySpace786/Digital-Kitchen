import "server-only";
import { Prisma } from "@prisma/client";
import { suggestCode } from "@/lib/organization/branch";
import { prisma } from "@/lib/prisma";
import { organizationReadyIn } from "./ready";

interface NewRestaurant { id: string; name: string; slug: string; currency: string; timezone: string; isActive?: boolean }

/** Gives a new restaurant its own organization, with itself as the main branch. Restaurants are never joined by name or owner. */
export async function createOrganization(tx: Prisma.TransactionClient, restaurant: NewRestaurant, ...ownerIds: string[]) {
  if (!(await organizationReadyIn(tx))) return null;
  const slugTaken = await tx.organization.count({ where: { slug: restaurant.slug } });
  const organization = await tx.organization.create({
    data: { id: `org_${restaurant.id}`, name: restaurant.name, slug: slugTaken ? `${restaurant.slug}-${restaurant.id.slice(-6)}` : restaurant.slug, currency: restaurant.currency, timezone: restaurant.timezone },
  });
  await tx.branch.create({ data: { restaurantId: restaurant.id, organizationId: organization.id, code: suggestCode(restaurant.slug, []), isMain: true, ...(restaurant.isActive === false && { status: "SUSPENDED" }) } });
  await tx.organizationGrant.createMany({
    data: ownerIds.map((userId) => ({ id: `grant_${userId}`, organizationId: organization.id, userId, role: "ORGANIZATION_OWNER", scope: "ALL" })), skipDuplicates: true,
  });
  return organization;
}

/**
 * Restaurants that an older version of the app registered after the database was updated.
 * Each gets its own organization, as the update itself would have given it.
 */
export async function adoptRestaurants() {
  const missing = await prisma.restaurant.findMany({ where: { branch: null }, select: { id: true, name: true, slug: true, currency: true, timezone: true, isActive: true, users: { where: { role: "OWNER" }, select: { id: true } } }, take: 200 });
  let adopted = 0;
  for (const { users, ...restaurant } of missing) {
    try {
      await prisma.$transaction((tx) => createOrganization(tx, restaurant, ...users.map((u) => u.id)));
      adopted += 1;
    } catch (error) {
      // Another server did the same in this moment.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
  }
  return adopted;
}
