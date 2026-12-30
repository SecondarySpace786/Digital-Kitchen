import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { readAttachment } from "@/services/cx/complaint.service";
import { requireCx } from "@/services/cx/ready";

export const GET = route<{ id: string; fileId: string }>(async (_request, { id, fileId }) => {
  const viewer = await requireTenantApiSession();
  await requireCx();
  const file = await readAttachment(viewer, id, fileId);
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename="${file.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
