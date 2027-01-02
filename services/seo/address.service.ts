import "server-only";
import type { Prisma } from "@prisma/client";
import { dishIdOf, dishPath, isReserved, profilePath, SLUG_MAX, slugProblem, type PublicPath } from "@/lib/seo/addresses";
import { formerSlugsOf, parseSeoSettings } from "@/lib/seo/settings";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { hasBranchPage } from "@/services/organization/public.service";
import { forGuests } from "@/services/organization/guests";
import { slugify } from "@/lib/utils";

type Db = Prisma.TransactionClient;

/** Staff sign in at places guests cannot see, such as a warehouse. */
const inUse = async (slug: string, staff = false) => prisma.restaurant.findUnique({ where: { ...(!staff && (await forGuests())), slug, isActive: true }, select: { id: true, alertThresholds: true } });

/** The present address of the restaurant that used this one before. Asked only for addresses nobody uses now, so it is never out of date. */
async function movedTo(slug: string) {
  const [row] = await prisma.$queryRaw<{ slug: string }[]>`
    SELECT "slug" FROM "Restaurant" WHERE "isActive" AND "alertThresholds"->'formerSlugs' ? ${slug.toLowerCase()} LIMIT 1`;
  return row?.slug ?? null;
}

/** The address a restaurant uses now, when it is asked for by one it used before. */
export const currentSlug = async (slug: string) => ((await inUse(slug, true)) ? slug : ((await movedTo(slug)) ?? slug));

export type Answer = { kind: "found" } | { kind: "missing" } | { kind: "moved"; path: string };
const FOUND: Answer = { kind: "found" };
const MISSING: Answer = { kind: "missing" };

async function profileAnswer({ slug, rest }: PublicPath, restaurant: { id: string; alertThresholds: unknown }): Promise<Answer> {
  if (!parseSeoSettings(restaurant.alertThresholds).publicProfileEnabled) return MISSING;
  const wanted = /^\/menu\/([^/]+)\/?$/.exec(rest)?.[1];
  if (!wanted) return FOUND;
  const dish = await prisma.menuItem.findFirst({
    where: { id: dishIdOf(wanted), restaurantId: restaurant.id, category: { isActive: true } }, select: { id: true, name: true },
  });
  if (!dish) return MISSING;
  const path = dishPath(slug, dish);
  return path === `${profilePath(slug)}/menu/${wanted}` ? FOUND : { kind: "moved", path };
}

/** Decides what a visitor of a public address gets, before anything of the page is sent. */
export async function findAddress(path: PublicPath): Promise<Answer> {
  const { root, slug, rest, api } = path;
  if (root === "/branches") return (await hasBranchPage(slug)) ? FOUND : MISSING;
  const restaurant = await inUse(slug, root === "/staff");
  if (restaurant) return root === "/restaurants" ? profileAnswer(path, restaurant) : FOUND;
  const now = await movedTo(slug);
  if (now) return { kind: "moved", path: `${root}/${now}${rest}` };
  // A table page explains for itself that its code is not valid.
  if (api || root === "/r") return FOUND;
  const lower = slug.toLowerCase();
  const typedInCapitals = lower !== slug && (await prisma.restaurant.count({ where: { slug: lower, isActive: true } })) > 0;
  return typedInCapitals ? { kind: "moved", path: `${root}/${lower}${rest}` } : MISSING;
}

const ownerOf = async (db: Db, slug: string) => {
  const [row] = await db.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Restaurant" WHERE "slug" = ${slug} OR "alertThresholds"->'formerSlugs' ? ${slug} LIMIT 1`;
  return row?.id ?? null;
};

const TAKEN = (slug: string) => `The address “${slug}” is already used by another restaurant.`;

/** True when a restaurant may take this address. An address another restaurant once printed stays with that restaurant. */
export async function isAddressFree(slug: string, restaurantId?: string, db: Db = prisma) {
  const owner = await ownerOf(db, slug);
  return !owner || owner === restaurantId;
}

/** Checks an address for a new restaurant. Inside a transaction, no one else can take it until that ends. */
export async function claimAddress(tx: Db, slug: string, restaurantId?: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('restaurant-address'))`;
  if (isReserved(slug)) throw new ConflictError("This address is used by the system. Choose another one.", { restaurantSlug: ["Choose another address."] });
  if (!(await isAddressFree(slug, restaurantId, tx))) throw new ConflictError(TAKEN(slug), { restaurantSlug: [TAKEN(slug)] });
}

const MAX_FORMER = 20;

/** Changes a restaurant's public address. The old one goes on leading to it, so printed QR codes keep working. */
export async function changeAddress(actor: { restaurantId: string; userId: string }, wanted: string) {
  const slug = slugify(wanted).slice(0, SLUG_MAX);
  const problem = slugProblem(slug);
  if (problem) throw new ConflictError(problem, { slug: [problem] });
  return prisma.$transaction(async (tx) => {
    await claimAddress(tx, slug, actor.restaurantId);
    await tx.$queryRaw`SELECT "id" FROM "Restaurant" WHERE "id" = ${actor.restaurantId} FOR UPDATE`;
    const current = await tx.restaurant.findUniqueOrThrow({
      where: { id: actor.restaurantId }, select: { slug: true, alertThresholds: true, demoWorkspace: { select: { restaurantId: true } } },
    });
    if (current.demoWorkspace) throw new ForbiddenError("The demo keeps its own address.");
    if (current.slug === slug) return current.slug;
    const formerSlugs = [...new Set([...formerSlugsOf(current.alertThresholds), current.slug])].filter((old) => old !== slug);
    if (formerSlugs.length > MAX_FORMER) throw new ConflictError("The address was changed too many times. Go back to one you used before.");
    const thresholds = (current.alertThresholds ?? {}) as Prisma.JsonObject;
    await tx.restaurant.update({ where: { id: actor.restaurantId }, data: { slug, alertThresholds: { ...thresholds, formerSlugs } } });
    await tx.staffActivityLog.create({
      data: {
        restaurantId: actor.restaurantId, userId: actor.userId, action: "Changed the public address", entityType: "Restaurant",
        entityId: actor.restaurantId, metadata: { from: current.slug, to: slug },
      },
    });
    return slug;
  });
}
