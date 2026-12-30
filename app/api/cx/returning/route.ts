import { z } from "zod";
import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { listReturning } from "@/services/cx/recognition.service";

export const GET = route(async (request) => {
  const viewer = await requireApiPermission("complaints.view");
  await requireCx();
  const { page } = z.object({ page: z.coerce.number().int().min(1).default(1) }).parse(query(request));
  return listReturning(viewer, page);
});
