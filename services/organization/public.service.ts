import "server-only";
import { parseOrganizationSettings } from "@/lib/organization/settings";
import { prisma } from "@/lib/prisma";
import { parseSeoSettings } from "@/lib/seo/settings";
import { organizationReady } from "./ready";

const branchFields = {
  id: true, name: true, slug: true, logoUrl: true, coverImageUrl: true, address: true, phone: true, currency: true, timezone: true, openingTime: true, closingTime: true, openingDays: true,
  onlineBookingEnabled: true, publicReviewsEnabled: true, alertThresholds: true, demoWorkspace: { select: { restaurantId: true } },
  deliverySettings: { select: { isEnabled: true } }, deliveryConfig: { select: { pickupLat: true, pickupLng: true } }, _count: { select: { menuItems: { where: { isAvailable: true } } } },
} as const;

/** The public page of an organization. Null when it does not exist, has one branch or the owner hides it. */
export async function publicOrganization(slug: string) {
  if (!(await organizationReady())) return null;
  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: {
      id: true, name: true, slug: true, logoUrl: true, currency: true, settings: true,
      branches: {
        where: { kind: "BRANCH", status: { in: ["ACTIVE", "CLOSED"] }, restaurant: { isActive: true } }, orderBy: [{ isMain: "desc" }, { code: "asc" }],
        select: { restaurantId: true, status: true, statusNote: true, city: true, latitude: true, longitude: true, mapUrl: true, whatsapp: true, holidays: true, restaurant: { select: branchFields } },
      },
    },
  });
  if (!organization || !parseOrganizationSettings(organization.settings).publicPage || organization.branches.length < 2) return null;
  return organization;
}

/** Addresses of the branch pages a search engine may list. */
export async function listedOrganizations(): Promise<string[]> {
  if (!(await organizationReady())) return [];
  const rows = await prisma.organization.findMany({
    where: { branches: { some: { kind: "BRANCH", isMain: false, status: { in: ["ACTIVE", "CLOSED"] }, restaurant: { isActive: true, demoWorkspace: { is: null } } } } },
    select: {
      slug: true, settings: true,
      branches: { where: { kind: "BRANCH", status: { in: ["ACTIVE", "CLOSED"] }, restaurant: { isActive: true } }, select: { restaurant: { select: { alertThresholds: true, demoWorkspace: { select: { restaurantId: true } }, _count: { select: { menuItems: { where: { isAvailable: true } } } } } } } },
    },
    orderBy: { createdAt: "asc" }, take: 5000,
  });
  return rows.filter((o) => parseOrganizationSettings(o.settings).publicPage && o.branches.length > 1 && o.branches.some(({ restaurant: r }) => {
    const seo = parseSeoSettings(r.alertThresholds);
    return seo.publicProfileEnabled && seo.allowIndexing && !r.demoWorkspace && r._count.menuItems > 0;
  })).map((o) => o.slug);
}

/** The organization's own page, when this branch has sisters a guest may have meant. */
export async function otherBranchesOf(restaurantId: string): Promise<{ slug: string } | null> {
  if (!(await organizationReady())) return null;
  const branch = await prisma.branch.findUnique({ where: { restaurantId }, select: { organization: { select: { slug: true } } } });
  return branch && (await hasBranchPage(branch.organization.slug)) ? { slug: branch.organization.slug } : null;
}
export const hasBranchPage = async (slug: string) => !!(await publicOrganization(slug));
