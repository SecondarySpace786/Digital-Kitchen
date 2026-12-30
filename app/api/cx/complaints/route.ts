import { NextResponse } from "next/server";
import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { createComplaint, createComplaintSchema, listComplaints, listComplaintsSchema } from "@/services/cx/complaint.service";
import { requireCx } from "@/services/cx/ready";

export const GET = route(async (request) => {
  const viewer = await requireApiPermission("complaints.view", "complaints.create");
  await requireCx();
  return listComplaints(viewer, listComplaintsSchema.parse(query(request)));
});

export const POST = route(async (request) => {
  const viewer = await requireApiPermission("complaints.create", "complaints.manage");
  await requireCx();
  const { id, reference } = await createComplaint(viewer, createComplaintSchema.parse(await request.json()));
  return NextResponse.json({ id, reference }, { status: 201 });
});
