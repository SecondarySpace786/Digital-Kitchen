import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { exportComplaints } from "@/services/cx/export.service";
import { requireCx } from "@/services/cx/ready";

export const GET = route(async (request) => {
  const viewer = await requireApiPermission("complaints.view");
  await requireCx();
  return exportComplaints(viewer, query(request));
});
