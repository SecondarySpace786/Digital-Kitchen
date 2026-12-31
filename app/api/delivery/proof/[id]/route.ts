import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { readProof } from "@/services/delivery/confirm.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route<{ id: string }>(async (_request, { id }) => {
  const viewer = await requireApiPermission("delivery.manage", "delivery.rider_only");
  await requireDelivery();
  const proof = await readProof(viewer, id);
  return new Response(new Uint8Array(proof.content), {
    headers: { "Content-Type": proof.mime, "Content-Disposition": `inline; filename="${proof.fileName}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
});
