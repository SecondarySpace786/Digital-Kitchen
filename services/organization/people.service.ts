import "server-only";
import type { Prisma } from "@prisma/client";
import { normalizeEmail, normalizePhone } from "@/lib/cx/recognition";
import { parseOrganizationSettings, type OrganizationSettings } from "@/lib/organization/settings";
import { prisma } from "@/lib/prisma";
import { organizationReady, organizationReadyIn } from "./ready";

type Db = Prisma.TransactionClient;
export type Proof = "PHONE" | "EMAIL" | "STAFF";

/** The same person's customer record in another branch. */
export interface Linked { customerId: string; restaurantId: string; branch: string }

interface LinkRow extends Linked { id: string; personId: string; settings: unknown }

/** Each customer's records in the other branches. Empty unless the owner lets branches share customers. */
async function linksOf(db: Db, customerIds: string[], allowed: (settings: OrganizationSettings, from: string, to: string) => boolean) {
  const result = new Map<string, Linked[]>();
  if (!customerIds.length || !(await organizationReadyIn(db))) return result;
  const rows = await db.$queryRaw<(LinkRow & { from: string })[]>`
    SELECT mine."customerId" AS id, mine."restaurantId" AS "from", other."customerId", other."restaurantId", r.name AS branch, p.id AS "personId", o.settings
    FROM "OrganizationCustomerLink" mine
    JOIN "OrganizationCustomerLink" other ON other."organizationCustomerId" = mine."organizationCustomerId" AND other."customerId" <> mine."customerId"
    JOIN "OrganizationCustomer" p ON p.id = mine."organizationCustomerId"
    JOIN "Organization" o ON o.id = p."organizationId"
    JOIN "Restaurant" r ON r.id = other."restaurantId"
    WHERE mine."customerId" = ANY(${customerIds}::text[])
    ORDER BY other."customerId"`;
  for (const { id, from, customerId, restaurantId, branch, settings } of rows) {
    const rules = parseOrganizationSettings(settings);
    if (!rules.customers.shared || !allowed(rules, from, restaurantId)) continue;
    result.set(id, [...(result.get(id) ?? []), { customerId, restaurantId, branch }]);
  }
  return result;
}

/** Records whose complaints the visited branch may act on. */
export const linkedForCare = (db: Db, customerIds: string[]) => linksOf(db, customerIds, (rules) => rules.customers.complaintAlerts);

/** Records whose points count here as well. */
export const linkedForRewards = (db: Db, customerIds: string[]) =>
  linksOf(db, customerIds, ({ loyalty }, from, to) => loyalty.scope === "ORGANIZATION" || (loyalty.scope === "SELECTED" && loyalty.branchIds.includes(from) && loyalty.branchIds.includes(to)));

/** How long a solved or older complaint from another branch still matters. */
export async function careDays(restaurantId: string) {
  const branch = await prisma.branch.findUnique({ where: { restaurantId }, select: { organization: { select: { settings: true } } } });
  return parseOrganizationSettings(branch?.organization.settings).customers.complaintDays;
}

/** The organization whose branches warn each other about complaints, or null when the owner does not want that. */
export async function careNetwork(restaurantId: string) {
  if (!(await organizationReady())) return null;
  const branch = await prisma.branch.findUnique({ where: { restaurantId }, select: { organizationId: true, organization: { select: { settings: true } } } });
  const { customers } = parseOrganizationSettings(branch?.organization.settings);
  return branch && customers.shared && customers.complaintAlerts ? { organizationId: branch.organizationId, days: customers.complaintDays } : null;
}

const sharedOrganization = async (db: Db, restaurantId: string) => {
  const branch = await db.branch.findUnique({ where: { restaurantId }, select: { organizationId: true, organization: { select: { settings: true } } } });
  return branch && parseOrganizationSettings(branch.organization.settings).customers.shared ? branch.organizationId : null;
};

export type LinkResult = "LINKED" | "KNOWN" | "CONFLICT" | "OFF";

/**
 * Files a customer under the person who proved this phone number or email address.
 * Two people are never joined here: when the contact already belongs to somebody else, head office decides.
 */
export async function linkPerson(tx: Db, organizationId: string, customer: { id: string; restaurantId: string }, channel: "PHONE" | "EMAIL", contact: string, provedBy: Proof = channel): Promise<LinkResult> {
  const clean = channel === "PHONE" ? normalizePhone(contact) : normalizeEmail(contact);
  if (!clean) return "OFF";
  const field = channel === "PHONE" ? "phone" : "email";
  // One proof at a time for the whole organization, so two branches cannot create the same person twice.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`people:${organizationId}`}))`;
  const [link, person] = await Promise.all([
    tx.organizationCustomerLink.findUnique({ where: { customerId: customer.id }, include: { person: true } }),
    tx.organizationCustomer.findFirst({ where: { organizationId, [field]: clean } }),
  ]);
  if (link) {
    if (person) return person.id === link.person.id ? "KNOWN" : "CONFLICT";
    if (!link.person[field]) await tx.organizationCustomer.update({ where: { id: link.person.id }, data: { [field]: clean } });
    return "KNOWN";
  }
  const owner = person ?? (await tx.organizationCustomer.create({ data: { organizationId, [field]: clean } }));
  const taken = person && (await tx.organizationCustomerLink.findUnique({ where: { organizationCustomerId_restaurantId: { organizationCustomerId: person.id, restaurantId: customer.restaurantId } } }));
  if (taken) return "CONFLICT";
  await tx.organizationCustomerLink.create({ data: { customerId: customer.id, organizationCustomerId: owner.id, restaurantId: customer.restaurantId, provedBy } });
  return "LINKED";
}

/** Called when a customer has just proven a contact in one branch. */
export async function linkProven(restaurantId: string, customerId: string | null, channel: "PHONE" | "EMAIL", contact: string) {
  if (!customerId || !(await organizationReady())) return;
  const organizationId = await sharedOrganization(prisma, restaurantId);
  if (organizationId) await prisma.$transaction((tx) => linkPerson(tx, organizationId, { id: customerId, restaurantId }, channel, contact));
}

/** Links everybody who proved a contact before the branches shared customers. Can be repeated. */
export async function linkEarlierProofs(organizationId: string, limit = 2000) {
  const rows = await prisma.$queryRaw<{ id: string; restaurantId: string; channel: "PHONE" | "EMAIL"; contact: string }[]>`
    SELECT DISTINCT ON (s."customerId") s."customerId" AS id, s."restaurantId", s.channel, s.contact
    FROM "CustomerSession" s JOIN "Branch" b ON b."restaurantId" = s."restaurantId"
    WHERE b."organizationId" = ${organizationId} AND s."customerId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "OrganizationCustomerLink" l WHERE l."customerId" = s."customerId")
    ORDER BY s."customerId", s."createdAt" DESC LIMIT ${limit}`;
  let linked = 0;
  for (const row of rows) {
    linked += Number((await prisma.$transaction((tx) => linkPerson(tx, organizationId, row, row.channel, row.contact))) === "LINKED");
  }
  return linked;
}

export async function linkAllEarlierProofs() {
  const organizations = await prisma.$queryRaw<{ id: string; settings: unknown }[]>`
    SELECT o.id, o.settings FROM "Organization" o WHERE (SELECT COUNT(*) FROM "Branch" b WHERE b."organizationId" = o.id) > 1`;
  let linked = 0;
  for (const { id } of organizations.filter((o) => parseOrganizationSettings(o.settings).customers.shared)) linked += await linkEarlierProofs(id);
  return linked;
}

const KEEP_MS = 60_000;
const neighbours = new Map<string, { at: number; ids: string[] }>();

/** Branches whose sign-in also counts here. Remembered briefly, because every guest page asks. */
export async function branchesSharingGuests(restaurantId: string): Promise<string[]> {
  const known = neighbours.get(restaurantId);
  if (known && Date.now() - known.at < KEEP_MS) return known.ids;
  if (!(await organizationReady())) return [];
  const organizationId = await sharedOrganization(prisma, restaurantId);
  const ids = organizationId
    ? (await prisma.branch.findMany({ where: { organizationId, kind: "BRANCH", status: { not: "ARCHIVED" }, restaurantId: { not: restaurantId } }, select: { restaurantId: true }, take: 200 })).map((b) => b.restaurantId)
    : [];
  neighbours.set(restaurantId, { at: Date.now(), ids });
  return ids;
}
export const forgetNeighbours = () => neighbours.clear();
