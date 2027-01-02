import "server-only";
import { normalizeEmail, normalizePhone } from "@/lib/cx/recognition";
import type { MessageChannel } from "@/lib/loyalty/campaigns";
import { prisma } from "@/lib/prisma";
import type { Tx } from "@/services/loyalty/ledger.service";
import { organizationReadyIn } from "@/services/organization/ready";

/** The same campaign in other branches. */
export async function siblingCampaigns(campaignId: string): Promise<{ groupId: string; ids: string[] } | null> {
  if (!(await organizationReadyIn(prisma))) return null;
  const own = await prisma.sharedRecord.findUnique({ where: { kind_targetId: { kind: "CAMPAIGN", targetId: campaignId } }, select: { sourceId: true } });
  if (!own) return null;
  const all = await prisma.sharedRecord.findMany({ where: { kind: "CAMPAIGN", sourceId: own.sourceId, targetId: { not: campaignId } }, select: { targetId: true } });
  return { groupId: own.sourceId, ids: all.map((r) => r.targetId) };
}

interface Contact { email: string | null; phone: string | null }
const address = (channel: string, c: Contact) => (channel === "EMAIL" ? normalizeEmail(c.email) : channel === "WHATSAPP" ? normalizePhone(c.phone) : null);

/**
 * Finds people who got this round from another branch, or who said no to this channel there.
 * It holds the other branches back until the transaction ends, so two of them cannot choose the same person.
 */
export async function alreadyReached(tx: Tx, group: { groupId: string; ids: string[] }, round: number, customerIds: string[]) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`campaign:${group.groupId}`}))`;
  if (!group.ids.length || !customerIds.length) return () => false;
  const [sent, refused, links] = await Promise.all([
    tx.$queryRaw<(Contact & { id: string; channel: string })[]>`
      SELECT c.id, c.email, c.phone, m.channel FROM "MarketingMessage" m JOIN "Customer" c ON c.id = m."customerId"
      WHERE m."campaignId" = ANY(${group.ids}::text[]) AND m.key LIKE 'campaign:%:' || ${round}::text || ':%' AND m.status <> 'CANCELLED'`,
    tx.$queryRaw<(Contact & { id: string; channel: string })[]>`
      SELECT c.id, c.email, c.phone, k.channel FROM "MarketingConsent" k JOIN "Customer" c ON c.id = k."customerId"
      WHERE NOT k.granted AND c."restaurantId" IN (SELECT "restaurantId" FROM "Campaign" WHERE id = ANY(${group.ids}::text[]))`,
    tx.$queryRaw<{ id: string; other: string }[]>`
      SELECT mine."customerId" AS id, other."customerId" AS other FROM "OrganizationCustomerLink" mine
      JOIN "OrganizationCustomerLink" other ON other."organizationCustomerId" = mine."organizationCustomerId" AND other."customerId" <> mine."customerId"
      WHERE mine."customerId" = ANY(${customerIds}::text[])`,
  ]);
  const taken = new Set([...sent, ...refused].flatMap((r) => [`${r.channel}:${r.id}`, ...(address(r.channel, r) ? [`${r.channel}:${address(r.channel, r)}`] : [])]));
  const others = Map.groupBy(links, (l) => l.id);
  return (person: Contact & { id: string }, channel: MessageChannel) => {
    const to = address(channel, person);
    return (!!to && taken.has(`${channel}:${to}`)) || (others.get(person.id) ?? []).some((l) => taken.has(`${channel}:${l.other}`));
  };
}
