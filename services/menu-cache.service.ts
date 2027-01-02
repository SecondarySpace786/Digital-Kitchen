import "server-only";
import { prisma } from "@/lib/prisma";
import { menuUpToDate } from "@/services/organization/menu.service";
import { cachedWhile } from "@/lib/tenant-cache";

/** Changes whenever any row of the menu is added, changed or removed, by whatever means: xmin is new for each write. */
async function menuVersion(restaurantId: string) {
  const [row] = await prisma.$queryRaw<{ version: string }[]>`
    WITH dish AS (SELECT id, xmin FROM "MenuItem" WHERE "restaurantId" = ${restaurantId}),
         combo AS (SELECT id, xmin FROM "ComboDeal" WHERE "restaurantId" = ${restaurantId}),
         part AS (
           SELECT id, xmin FROM dish
           UNION ALL SELECT id, xmin FROM combo
           UNION ALL SELECT id, xmin FROM "MenuCategory" WHERE "restaurantId" = ${restaurantId}
           UNION ALL SELECT v.id, v.xmin FROM "MenuItemVariant" v JOIN dish ON dish.id = v."menuItemId"
           UNION ALL SELECT m.id, m.xmin FROM "MenuItemModifier" m JOIN dish ON dish.id = m."menuItemId"
           UNION ALL SELECT i.id, i.xmin FROM "ComboDealItem" i JOIN combo ON combo.id = i."comboDealId"
         )
    SELECT COUNT(*) || ':' || COALESCE(SUM(hashtextextended(id || xmin::text, 0)::numeric), 0) AS version FROM part`;
  return row.version;
}

/** Menu data for one screen, read again only after the menu has changed. */
export const cachedMenu = async <T>(restaurantId: string, screen: string, load: () => Promise<T>) =>
  menuUpToDate().then(() => menuVersion(restaurantId)).then((version) => cachedWhile(restaurantId, `menu:${screen}`, version, load));

/** Combos are kept with their dates, because a deal starts and ends without anybody changing it. */
export const isOnOffer = (combo: { validFrom: Date | null; validUntil: Date | null }, now = Date.now()) =>
  (combo.validFrom?.getTime() ?? now) <= now && (combo.validUntil?.getTime() ?? now) >= now;
