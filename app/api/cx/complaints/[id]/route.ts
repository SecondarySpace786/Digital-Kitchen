import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { changeComplaint, changeComplaintSchema, complaintDetail } from "@/services/cx/complaint.service";
import { requireCx } from "@/services/cx/ready";

type Params = { id: string };

export const GET = route<Params>(async (_request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  return complaintDetail(viewer, id);
});

export const PATCH = route<Params>(async (request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  await changeComplaint(viewer, id, changeComplaintSchema.parse(await request.json()));
  return complaintDetail(viewer, id);
});
