import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { addAttachment } from "@/services/cx/complaint.service";
import { requireCx } from "@/services/cx/ready";

export const POST = route<{ id: string }>(async (request, { id }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) throw new AppError("Choose a file.", 422, "FILE_REQUIRED");
  return NextResponse.json(await addAttachment(viewer, id, file), { status: 201 });
});
