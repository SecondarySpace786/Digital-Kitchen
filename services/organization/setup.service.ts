import "server-only";
import type { Prisma } from "@prisma/client";
import { suggestCode } from "@/lib/organization/branch";
import { organizationReadyIn } from "./ready";

interface NewRestaurant { id: string; name: string; slug: string; currency: string; timezone: string }

/** Gives a new restaurant its own organization, with itself as the main branch. Restaurants are never joined by name or owner. */
export async function createOrganization(tx: Prisma.TransactionClient, restaurant: NewRestaurant, ownerId?: string) {
  if (!(await organizationReadyIn(tx))) return null;
  const organization = await tx.organization.create({
    data: { id: `org_${restaurant.id}`, name: restaurant.name, slug: restaurant.slug, currency: restaurant.currency, timezone: restaurant.timezone },
  });
  await tx.branch.create({ data: { restaurantId: restaurant.id, organizationId: organization.id, code: suggestCode(restaurant.slug, []), isMain: true } });
  if (ownerId) {
    await tx.organizationGrant.create({ data: { id: `grant_${ownerId}`, organizationId: organization.id, userId: ownerId, role: "ORGANIZATION_OWNER", scope: "ALL" } });
  }
  return organization;
}
