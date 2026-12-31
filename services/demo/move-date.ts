import "server-only";
import { Prisma } from "@prisma/client";
import { presentEntities } from "@/lib/backup/database";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const MODELS = Prisma.dmmf.datamodel.models;
const modelOf = (name: string) => MODELS.find((m) => m.name === name)!;
const hasTenant = (name: string) => modelOf(name).fields.some((f) => f.name === "restaurantId");
const q = (name: string) => Prisma.raw(`"${name}"`);
const KEEP: string[] = ["Restaurant", "User"];

/** The rows of a demo table, reached through its parent when it has no restaurant of its own. */
function belongs(model: string, restaurantId: string) {
  if (hasTenant(model)) return Prisma.sql`"restaurantId" = ${restaurantId}`;
  const parent = modelOf(model).fields.find((f) => f.relationFromFields?.length && hasTenant(f.type));
  return parent ? Prisma.sql`${q(parent.relationFromFields![0])} IN (SELECT id FROM ${q(parent.type)} WHERE "restaurantId" = ${restaurantId})` : null;
}

/**
 * Starts a new demo day: everything recorded so far happened one day earlier,
 * so yesterday is complete and today is empty. The computer's clock is not touched.
 */
export async function moveDemoDate(restaurantId: string, days = 1) {
  await prisma.$transaction(async (tx) => {
    // Checked inside the transaction: only a demo workspace is ever moved.
    if (!(await tx.demoWorkspace.findUnique({ where: { restaurantId } }))) throw new NotFoundError("Demo workspace not found.");
    const step = Prisma.raw(`interval '${Math.trunc(days)} day'`);
    for (const { model } of await presentEntities(tx)) {
      const dates = modelOf(model).fields.filter((f) => f.type === "DateTime").map((f) => q(f.name));
      const where = belongs(model, restaurantId);
      if (!dates.length || !where || KEEP.includes(model)) continue;
      await tx.$executeRaw`UPDATE ${q(model)} SET ${Prisma.join(dates.map((d) => Prisma.sql`${d} = ${d} - ${step}`))} WHERE ${where}`;
      if (model !== "BusinessAlert") continue;
      // Alerts carry their day as text. The mark keeps two neighbouring days from meeting halfway.
      await tx.$executeRaw`UPDATE "BusinessAlert" SET "dedupeKey" = '~' || replace("dedupeKey", day, to_char(day::date - ${step}, 'YYYY-MM-DD')), day = to_char(day::date - ${step}, 'YYYY-MM-DD') WHERE "restaurantId" = ${restaurantId}`;
      await tx.$executeRaw`UPDATE "BusinessAlert" SET "dedupeKey" = substr("dedupeKey", 2) WHERE "restaurantId" = ${restaurantId} AND "dedupeKey" LIKE '~%'`;
    }
  }, { timeout: 280_000, maxWait: 15_000 });
}
