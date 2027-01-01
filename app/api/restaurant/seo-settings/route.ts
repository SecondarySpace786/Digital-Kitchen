import { route } from "@/lib/route";
import { seoChangeSchema } from "@/lib/seo/settings";
import { requireApiPermission } from "@/lib/tenant";
import { readSeoSettings, saveSeoSettings } from "@/services/seo/settings.service";

export const GET = route(async () => readSeoSettings((await requireApiPermission("settings.manage")).restaurantId));

export const PATCH = route(async (request) => {
  const { restaurantId, userId } = await requireApiPermission("settings.manage");
  return saveSeoSettings({ restaurantId, userId }, seoChangeSchema.parse(await request.json()));
});
