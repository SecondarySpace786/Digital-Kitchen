import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { readCustomerCode } from "@/lib/cx/customer-code";
import { prisma } from "@/lib/prisma";

export interface CustomerDirectoryRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  loyaltyPoints: number;
  totalVisits: number;
  ordersCount: number;
  reviewsCount: number;
  totalSpent: number;
  lastVisitAt: string;
  createdAt: string;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    totalAmount: number;
    status: string;
    orderType: string;
    createdAt: string;
  }>;
}

export const CUSTOMER_FILTERS = ["ALL", "REPEAT", "REWARD_READY", "INACTIVE"] as const;

export const customerQuerySchema = z.object({
  q: z.string().trim().max(100).catch("").default(""),
  filter: z.enum(CUSTOMER_FILTERS).catch("ALL").default("ALL"),
  days: z.coerce.number().int().min(1).max(3650).catch(30).default(30),
  page: z.coerce.number().int().min(1).catch(1).default(1),
  size: z.coerce.number().int().min(1).max(100).catch(6).default(6),
  /** Opens one customer from a link, whichever page they are on. */
  customer: z.string().max(60).optional(),
});
export type CustomerQuery = z.infer<typeof customerQuerySchema>;

export interface CustomerDirectory {
  customers: CustomerDirectoryRow[];
  linked: CustomerDirectoryRow | null;
  matching: number;
  page: number;
  pages: number;
  /** About every customer, whatever the search. */
  summary: { total: number; repeat: number; visits: number; points: number; inactive: number };
}

export const EMPTY_DIRECTORY: CustomerDirectory = {
  customers: [], linked: null, matching: 0, page: 1, pages: 1,
  summary: { total: 0, repeat: 0, visits: 0, points: 0, inactive: 0 },
};

/** Every customer with what their orders add up to. */
const factsOf = (restaurantId: string) => Prisma.sql`
  facts AS (
    SELECT c.id, c.name, c.email, c.phone, c."loyaltyPoints", c."updatedAt",
           GREATEST(c."totalVisits", COALESCE(o.orders, 0))::int AS visits,
           COALESCE(o.orders, 0)::int AS orders, COALESCE(o.spent, 0) AS spent,
           COALESCE(o.last, c."updatedAt") AS last
    FROM "Customer" c
    LEFT JOIN (
      SELECT "customerId", COUNT(*) AS orders, MAX("createdAt") AS last,
             SUM("totalAmount") FILTER (WHERE status <> 'CANCELLED') AS spent
      FROM "Order" WHERE "restaurantId" = ${restaurantId} AND "customerId" IS NOT NULL GROUP BY 1
    ) o ON o."customerId" = c.id
    WHERE c."restaurantId" = ${restaurantId}
  )`;

const likeText = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

function searchFor(q: string) {
  if (!q) return Prisma.sql`TRUE`;
  const code = readCustomerCode(q);
  if (code) return Prisma.sql`RIGHT(id, 6) ILIKE ${`${code}%`}`;
  const text = likeText(q);
  return Prisma.sql`(name ILIKE ${text} OR email ILIKE ${text} OR phone ILIKE ${text} OR RIGHT(id, 6) ILIKE ${text})`;
}

const FILTERS: Record<CustomerQuery["filter"], (quietSince: Date) => Prisma.Sql> = {
  ALL: () => Prisma.sql`TRUE`,
  REPEAT: () => Prisma.sql`visits >= 2`,
  REWARD_READY: () => Prisma.sql`"loyaltyPoints" >= 50`,
  INACTIVE: (quietSince) => Prisma.sql`last <= ${quietSince}`,
};

type Fact = { id: string; visits: number; orders: number; spent: Prisma.Decimal; last: Date };

async function describe(restaurantId: string, facts: Fact[]): Promise<CustomerDirectoryRow[]> {
  const customers = await prisma.customer.findMany({
    where: { restaurantId, id: { in: facts.map((f) => f.id) } },
    include: {
      orders: {
        select: { id: true, orderNumber: true, totalAmount: true, status: true, orderType: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 15,
      },
      _count: { select: { reviews: true } },
    },
  });
  const byId = new Map(customers.map((c) => [c.id, c]));
  return facts.flatMap((fact) => {
    const c = byId.get(fact.id);
    return !c ? [] : [{
      id: c.id, name: c.name, email: c.email, phone: c.phone,
      loyaltyPoints: c.loyaltyPoints,
      totalVisits: fact.visits,
      ordersCount: fact.orders,
      reviewsCount: c._count.reviews,
      totalSpent: Number(fact.spent),
      lastVisitAt: fact.last.toISOString(),
      createdAt: c.createdAt.toISOString(),
      recentOrders: c.orders.map((o) => ({ ...o, totalAmount: Number(o.totalAmount), createdAt: o.createdAt.toISOString() })),
    }];
  });
}

/** One page of customers with visits, points, spending and recent orders. */
export async function customerDirectory(restaurantId: string, query: CustomerQuery, now = new Date()): Promise<CustomerDirectory> {
  const quietSince = new Date(now.getTime() - query.days * 86_400_000);
  const facts = factsOf(restaurantId);
  const matches = Prisma.sql`${searchFor(query.q)} AND ${FILTERS[query.filter](quietSince)}`;

  const [totals] = await prisma.$queryRaw<(CustomerDirectory["summary"] & { matching: number })[]>`
    WITH ${facts}
    SELECT COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE visits >= 2))::int AS repeat,
           COALESCE(SUM(visits), 0)::int AS visits, COALESCE(SUM("loyaltyPoints"), 0)::int AS points,
           (COUNT(*) FILTER (WHERE last <= ${quietSince}))::int AS inactive,
           (COUNT(*) FILTER (WHERE ${matches}))::int AS matching
    FROM facts`;
  const { matching, ...summary } = totals;
  const pages = Math.max(1, Math.ceil(matching / query.size));
  const page = Math.min(query.page, pages);
  const [rows, linked] = await Promise.all([
    prisma.$queryRaw<Fact[]>`
      WITH ${facts}
      SELECT id, visits, orders, spent, last FROM facts WHERE ${matches}
      ORDER BY visits DESC, "updatedAt" DESC, id LIMIT ${query.size} OFFSET ${(page - 1) * query.size}`,
    query.customer
      ? prisma.$queryRaw<Fact[]>`WITH ${facts} SELECT id, visits, orders, spent, last FROM facts WHERE id = ${query.customer}`
      : [],
  ]);
  const described = await describe(restaurantId, [...rows, ...linked]);
  return {
    customers: described.slice(0, rows.length),
    linked: linked.length ? (described.at(-1) ?? null) : null,
    matching, page, pages, summary,
  };
}
