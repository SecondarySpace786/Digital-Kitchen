import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { customerTimeline } from "@/services/cx/timeline.service";

export const GET = route<{ id: string }>(async (_request, { id }) => {
  const viewer = await requireApiPermission("customers.view");
  await requireCx();
  return customerTimeline(viewer, id);
});
