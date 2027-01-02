import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { isOpenComplaint } from "@/lib/cx/complaints";
import { normalizeEmail, normalizePhone } from "@/lib/cx/recognition";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { parseStructuredReviewComment } from "@/lib/review-comment";
import { cxReady } from "@/services/cx/ready";
import { openLedger } from "@/services/loyalty/ledger.service";
import { enroll } from "@/services/loyalty/membership.service";
import { loyaltyReady, requireLoyalty } from "@/services/loyalty/ready";
import { issueVoucher } from "@/services/loyalty/voucher.service";
import { id, logOrganization, money, orgAction, text, type OrgActor, type OrgResource } from "./context";
import { linkEarlierProofs, linkPerson } from "./people.service";

const PAGE = 25;
const see = (actor: OrgActor) => actor.where("org.customers").filter((b) => b.kind === "BRANCH");

const querySchema = z.object({
  q: z.string().trim().max(100).catch("").default(""),
  branch: z.string().max(60).catch("").default(""),
  show: z.enum(["ALL", "SEVERAL", "REPEAT"]).catch("ALL").default("ALL"),
  sort: z.enum(["RECENT", "SPENT", "VISITS"]).catch("RECENT").default("RECENT"),
  page: z.coerce.number().int().min(1).catch(1).default(1),
});

interface PersonRow { id: string; name: string | null; phone: string | null; email: string | null; branches: string[]; orders: number; spent: number; points: number; last: Date; total: number }

/** One row per person. Records are only put together when the same contact was proven in each branch. */
async function directory(actor: OrgActor, query: URLSearchParams) {
  const q = querySchema.parse(Object.fromEntries(query));
  const branches = see(actor);
  const ids = branches.map((b) => b.id);
  const { shared } = actor.organization.settings.customers;
  const like = `%${q.q.replace(/[\\%_]/g, "\\$&")}%`;
  const digits = q.q.replace(/\D/g, "").slice(-9);
  const people = Prisma.sql`
    WITH records AS (
      SELECT c.id, c.name, c.phone, c.email, c."restaurantId", c."loyaltyPoints", c."updatedAt", ${shared ? Prisma.sql`COALESCE(l."organizationCustomerId", c.id)` : Prisma.sql`c.id`} AS person
      FROM "Customer" c LEFT JOIN "OrganizationCustomerLink" l ON l."customerId" = c.id WHERE c."restaurantId" = ANY(${ids}::text[])
    ), sales AS (
      SELECT "customerId", COUNT(*)::int AS orders, SUM("totalAmount") AS spent, MAX("createdAt") AS last FROM "Order"
      WHERE "restaurantId" = ANY(${ids}::text[]) AND "customerId" IS NOT NULL AND status <> 'CANCELLED' GROUP BY 1
    ), people AS (
      SELECT r.person AS id, (array_agg(r.name ORDER BY r."updatedAt" DESC) FILTER (WHERE r.name IS NOT NULL))[1] AS name,
        (array_agg(r.phone ORDER BY r."updatedAt" DESC) FILTER (WHERE r.phone IS NOT NULL))[1] AS phone, (array_agg(r.email ORDER BY r."updatedAt" DESC) FILTER (WHERE r.email IS NOT NULL))[1] AS email,
        array_agg(r."restaurantId" ORDER BY COALESCE(s.orders, 0) DESC) AS branches, COALESCE(SUM(s.orders), 0)::int AS orders, COALESCE(SUM(s.spent), 0)::float8 AS spent,
        SUM(r."loyaltyPoints")::int AS points, COALESCE(MAX(s.last), MAX(r."updatedAt")) AS last,
        bool_or(${q.q ? Prisma.sql`r.name ILIKE ${like} OR r.email ILIKE ${like} OR r.phone ILIKE ${like} ${digits.length >= 6 ? Prisma.sql`OR regexp_replace(COALESCE(r.phone, ''), '\\D', '', 'g') LIKE ${`%${digits}`}` : Prisma.empty}` : Prisma.sql`TRUE`}) AS hit
      FROM records r LEFT JOIN sales s ON s."customerId" = r.id GROUP BY 1
    )`;
  const where = Prisma.sql`hit ${q.branch ? Prisma.sql`AND ${q.branch} = ANY(branches)` : Prisma.empty} ${q.show === "SEVERAL" ? Prisma.sql`AND cardinality(branches) > 1` : q.show === "REPEAT" ? Prisma.sql`AND orders > 1` : Prisma.empty}`;
  const order = { RECENT: Prisma.sql`last DESC`, SPENT: Prisma.sql`spent DESC`, VISITS: Prisma.sql`orders DESC` }[q.sort];
  const [rows, [summary], duplicates] = await Promise.all([
    prisma.$queryRaw<PersonRow[]>`${people} SELECT id, name, phone, email, branches, orders, spent, points, last, COUNT(*) OVER ()::int AS total FROM people WHERE ${where} ORDER BY ${order}, id LIMIT ${PAGE} OFFSET ${(q.page - 1) * PAGE}`,
    prisma.$queryRaw<{ people: number; several: number; repeat: number; spent: number }[]>`${people} SELECT COUNT(*)::int AS people, COUNT(*) FILTER (WHERE cardinality(branches) > 1)::int AS several, COUNT(*) FILTER (WHERE orders > 1)::int AS repeat, COALESCE(SUM(spent), 0)::float8 AS spent FROM people`,
    shared && branches.length > 1 ? findDuplicates(ids) : [],
  ]);
  const names = new Map(branches.map((b) => [b.id, b.name]));
  return {
    shared, loyalty: actor.organization.settings.loyalty.scope, currency: actor.organization.currency, branches: branches.map(({ id: branchId, name }) => ({ id: branchId, name })),
    summary, page: q.page, pages: Math.max(1, Math.ceil((rows[0]?.total ?? 0) / PAGE)), total: rows[0]?.total ?? 0,
    rows: rows.map((row) => ({ ...row, total: undefined, branches: row.branches.map((b) => names.get(b) ?? "Branch") })),
    duplicates: duplicates.map((group) => ({ contact: group.contact, records: group.records.map((r) => ({ ...r, branch: names.get(r.restaurantId) ?? "Branch" })) })),
    mayGive: actor.canEverywhere("org.customers"),
  };
}

interface Duplicate { contact: string; records: { id: string; name: string | null; phone: string | null; email: string | null; restaurantId: string; linked: boolean }[] }

/** Records with the same contact that nobody proved to be one person yet. Names are never compared. */
const findDuplicates = (ids: string[]) => prisma.$queryRaw<Duplicate[]>`
  WITH records AS (
    SELECT c.id, c.name, c.phone, c.email, c."restaurantId", COALESCE(l."organizationCustomerId", c.id) AS person, l."customerId" IS NOT NULL AS linked
    FROM "Customer" c LEFT JOIN "OrganizationCustomerLink" l ON l."customerId" = c.id WHERE c."restaurantId" = ANY(${ids}::text[])
  ), contacts AS (
    SELECT *, right(regexp_replace(phone, '\\D', '', 'g'), 9) AS contact FROM records WHERE length(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g')) >= 9
    UNION ALL SELECT *, lower(trim(email)) FROM records WHERE email LIKE '%_@_%'
  )
  SELECT CASE WHEN contact LIKE '%@%' THEN contact ELSE MAX(phone) END AS contact,
    jsonb_agg(jsonb_build_object('id', id, 'name', name, 'phone', phone, 'email', email, 'restaurantId', "restaurantId", 'linked', linked) ORDER BY "restaurantId", id) AS records
  FROM contacts GROUP BY contacts.contact HAVING COUNT(DISTINCT person) > 1 AND COUNT(DISTINCT "restaurantId") > 1 ORDER BY COUNT(*) DESC, 1 LIMIT 50`;

/** The records of one person in the branches this person may see. */
async function recordsOf(actor: OrgActor, personId: string) {
  const ids = see(actor).map((b) => b.id);
  const { shared } = actor.organization.settings.customers;
  const records = await prisma.customer.findMany({
    where: { restaurantId: { in: ids }, OR: [{ id: personId }, ...(shared ? [{ organizationLink: { is: { organizationCustomerId: personId } } }] : [])] },
    select: { id: true, name: true, phone: true, email: true, restaurantId: true, loyaltyPoints: true, createdAt: true, preference: { select: { language: true, allergies: true, diets: true, favourites: true } }, organizationLink: { select: { provedBy: true, organizationCustomerId: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (!records.length) throw new NotFoundError("Customer not found.");
  return records;
}

async function profile(actor: OrgActor, personId: string) {
  const records = await recordsOf(actor, personId);
  const ids = records.map((r) => r.id);
  const mine = { customerId: { in: ids } };
  const [sales, dishes, reviews, complaints, members, consents, recent] = await Promise.all([
    prisma.order.groupBy({ by: ["restaurantId"], where: { ...mine, status: { not: "CANCELLED" } }, _count: true, _sum: { totalAmount: true }, _max: { createdAt: true }, _min: { createdAt: true } }),
    prisma.$queryRaw<{ name: string; quantity: number }[]>`
      SELECT i."nameSnapshot" AS name, SUM(i.quantity)::int AS quantity FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" WHERE o."customerId" = ANY(${ids}::text[]) AND o.status <> 'CANCELLED' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 6`,
    prisma.review.findMany({ where: mine, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, rating: true, comment: true, createdAt: true, restaurantId: true } }),
    (await cxReady()) ? prisma.complaint.findMany({ where: { ...mine, onHold: false }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, reference: true, category: true, status: true, satisfaction: true, createdAt: true, restaurantId: true, events: { where: { kind: "BRANCH" }, orderBy: { createdAt: "asc" }, select: { message: true, createdAt: true } } } }) : [],
    (await loyaltyReady()) ? prisma.membership.findMany({ where: mine, select: { restaurantId: true, number: true, status: true, levelId: true } }) : [],
    (await loyaltyReady()) ? prisma.marketingConsent.findMany({ where: mine, select: { restaurantId: true, channel: true, granted: true } }) : [],
    prisma.order.findMany({ where: mine, orderBy: { createdAt: "desc" }, take: 15, select: { id: true, orderNumber: true, orderType: true, status: true, totalAmount: true, createdAt: true, restaurantId: true } }),
  ]);
  const levels = await prisma.membershipLevel.findMany({ where: { id: { in: members.flatMap((m) => m.levelId ?? []) } }, select: { id: true, name: true } });
  const favourites = records.flatMap((r) => (r.preference?.favourites as string[] | undefined) ?? []);
  const favouriteDishes = favourites.length ? await prisma.menuItem.findMany({ where: { id: { in: favourites } }, select: { name: true } }) : [];
  const nameOf = (branchId: string) => actor.branches.find((b) => b.id === branchId)?.name ?? "Branch";
  const latest = records.at(-1)!;
  const unique = (values: string[]) => [...new Set(values)];
  return {
    id: personId, name: latest.name ?? records.find((r) => r.name)?.name ?? null, phone: records.find((r) => r.phone)?.phone ?? null, email: records.find((r) => r.email)?.email ?? null,
    currency: actor.organization.currency,
    branches: records.map((r) => {
      const sale = sales.find((s) => s.restaurantId === r.restaurantId);
      const member = members.find((m) => m.restaurantId === r.restaurantId);
      return {
        customerId: r.id, branchId: r.restaurantId, name: nameOf(r.restaurantId), provedBy: r.organizationLink?.provedBy ?? null, visits: sale?._count ?? 0, spent: Number(sale?._sum.totalAmount ?? 0),
        first: sale?._min.createdAt ?? r.createdAt, last: sale?._max.createdAt ?? null, points: r.loyaltyPoints, member: member && { number: member.number, status: member.status, level: levels.find((l) => l.id === member.levelId)?.name ?? null },
        consents: consents.filter((c) => c.restaurantId === r.restaurantId && c.granted).map((c) => c.channel),
      };
    }).sort((a, b) => b.visits - a.visits),
    favourites: { ordered: dishes, saved: unique(favouriteDishes.map((d) => d.name)) },
    preferences: { languages: unique(records.flatMap((r) => r.preference?.language ?? [])), allergies: unique(records.flatMap((r) => r.preference?.allergies ?? [])), diets: unique(records.flatMap((r) => r.preference?.diets ?? [])) },
    feedback: {
      average: reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : null,
      rows: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: parseStructuredReviewComment(r.comment).writtenComment ?? "", at: r.createdAt, branch: nameOf(r.restaurantId) })),
    },
    // What was wrong and how it ended. Internal notes stay in the branch that wrote them.
    complaints: complaints.map((c) => ({ id: c.id, reference: c.reference, category: c.category, open: isOpenComplaint(c.status), status: c.status, satisfaction: c.satisfaction, at: c.createdAt, branch: nameOf(c.restaurantId), later: c.events.map((e) => ({ message: e.message, at: e.createdAt })) })),
    orders: recent.map((o) => ({ id: o.id, number: o.orderNumber, type: o.orderType, status: o.status, total: Number(o.totalAmount), at: o.createdAt, branch: nameOf(o.restaurantId) })),
  };
}

const giftSchema = z.object({
  personId: id, requestId: z.uuid(), name: text.max(80), type: z.enum(["PERCENT", "FIXED"]), value: money.positive("Enter how much it is worth."), minOrder: money.default(0),
  validDays: z.coerce.number().int().min(1).max(365), reason: text.max(200),
}).refine((g) => g.type !== "PERCENT" || g.value <= 100, { path: ["value"], message: "A percentage cannot be more than 100." });

export const customersResource = {
  any: ["org.customers"],
  read: async (actor, query) => {
    const person = query.get("person");
    return person ? profile(actor, person) : directory(actor, query);
  },
  actions: {
    /** Staff checked with the customer that two records with the same contact are the same person. */
    join: orgAction(["org.customers"], z.object({ first: id, second: id }), async (actor, input) => {
      if (!actor.organization.settings.customers.shared) throw new ConflictError("The branches do not share customers.");
      const ids = see(actor).map((b) => b.id);
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`people:${actor.organization.id}`}))`;
        const records = await tx.customer.findMany({ where: { id: { in: [input.first, input.second] }, restaurantId: { in: ids } }, include: { organizationLink: true } });
        if (records.length !== 2) throw new NotFoundError("Customer not found.");
        const [a, b] = records;
        if (a.restaurantId === b.restaurantId) throw new ConflictError("Both records are in the same branch. Join them there.");
        const phone = normalizePhone(a.phone), email = normalizeEmail(a.email);
        const channel = phone && phone === normalizePhone(b.phone) ? "PHONE" : email && email === normalizeEmail(b.email) ? "EMAIL" : null;
        if (!channel) throw new ConflictError("These records have different phone numbers and email addresses, so they cannot be joined.");
        if (a.organizationLink && b.organizationLink) {
          if (a.organizationLink.organizationCustomerId === b.organizationLink.organizationCustomerId) return;
          const [keep, move] = [a.organizationLink.organizationCustomerId, b.organizationLink.organizationCustomerId];
          const held = await tx.organizationCustomerLink.findMany({ where: { organizationCustomerId: { in: [keep, move] } } });
          if (new Set(held.map((h) => h.restaurantId)).size !== held.length) throw new ConflictError("This person already has another record in one of these branches. Separate that record first.");
          await tx.organizationCustomerLink.updateMany({ where: { organizationCustomerId: move }, data: { organizationCustomerId: keep } });
          await tx.organizationCustomer.delete({ where: { id: move } });
        } else {
          for (const record of [...records].sort((x, y) => Number(!!y.organizationLink) - Number(!!x.organizationLink))) {
            const result = await linkPerson(tx, actor.organization.id, record, channel, channel === "PHONE" ? phone : email, "STAFF");
            if (result === "CONFLICT") throw new ConflictError("This contact already belongs to another person in the same branch. Separate that record first.");
          }
          const people = await tx.organizationCustomerLink.findMany({ where: { customerId: { in: [a.id, b.id] } }, distinct: ["organizationCustomerId"] });
          if (people.length !== 1) throw new ConflictError("This contact already belongs to another person. Separate that record first.");
        }
        await logOrganization(tx, actor, { kind: "CUSTOMERS", action: "Joined two customer records after checking with the customer", refId: a.id, details: { customers: [a.id, b.id] } });
      });
    }),
    separate: orgAction(["org.customers"], z.object({ customerId: id }), async (actor, input) => {
      const ids = see(actor).map((b) => b.id);
      await prisma.$transaction(async (tx) => {
        const link = await tx.organizationCustomerLink.findFirst({ where: { customerId: input.customerId, restaurantId: { in: ids } } });
        if (!link) throw new NotFoundError("This record is not joined with another one.");
        // A record of its own, so the daily check does not join it again.
        const alone = await tx.organizationCustomer.create({ data: { organizationId: actor.organization.id } });
        await tx.organizationCustomerLink.update({ where: { customerId: link.customerId }, data: { organizationCustomerId: alone.id } });
        await logOrganization(tx, actor, { branchId: link.restaurantId, kind: "CUSTOMERS", action: "Separated a customer record", refId: link.customerId });
      });
    }),
    /** Joins people who proved their contact before sharing was switched on. */
    match: orgAction(["org.customers"], z.object({}), async (actor) => {
      if (!actor.organization.settings.customers.shared) throw new ConflictError("The branches do not share customers.");
      return { linked: await linkEarlierProofs(actor.organization.id) };
    }),
    /** A voucher the customer can use in any branch that shares rewards. */
    give: orgAction(["org.customers"], giftSchema, async (actor, input) => {
      await requireLoyalty();
      const records = await recordsOf(actor, input.personId);
      const [home] = records;
      actor.at(home.restaurantId, "org.customers");
      await prisma.$transaction(async (tx) => {
        await openLedger(tx, home.restaurantId);
        await enroll(tx, home.restaurantId, home.id, "STAFF", { id: actor.userId, name: actor.name });
        const { isNew } = await issueVoucher(tx, {
          restaurantId: home.restaurantId, customerId: home.id, key: `org:${input.requestId}`, source: "ORGANIZATION", name: input.name, type: input.type, config: input.type === "PERCENT" ? { percent: input.value } : { amount: input.value }, minOrder: input.minOrder, validDays: input.validDays,
          actor: { id: actor.userId, name: actor.name },
        });
        if (isNew) await logOrganization(tx, actor, { branchId: home.restaurantId, kind: "CUSTOMERS", action: `Gave a voucher: ${input.name}`, refId: home.id, details: { type: input.type, value: input.value, reason: input.reason } });
      });
    }),
  },
} satisfies OrgResource;
