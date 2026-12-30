import { NextResponse } from "next/server";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { requestRecovery, requestRecoverySchema } from "@/services/cx/recovery.service";

export const POST = route<{ id: string }>(async (request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  const recovery = await requestRecovery(viewer, id, requestRecoverySchema.parse(await request.json()));
  return NextResponse.json({ id: recovery.id }, { status: 201 });
});
