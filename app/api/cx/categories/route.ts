import { z } from "zod";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { categoriesOf, saveCategories } from "@/services/cx/complaint.service";
import { requireCx } from "@/services/cx/ready";

const schema = z.object({ group: z.string().trim().min(2).max(60), name: z.string().trim().min(2).max(80), isActive: z.boolean() });

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("complaints.view", "complaints.create", "settings.manage");
  await requireCx();
  return { groups: await categoriesOf(restaurantId) };
});

export const PUT = route(async (request) => {
  const viewer = await requireApiPermission("settings.manage");
  await requireCx();
  return { groups: await saveCategories(viewer, schema.parse(await request.json())) };
});
