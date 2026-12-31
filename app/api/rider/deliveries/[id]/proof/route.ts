import { z } from "zod";
import { AppError, ForbiddenError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { saveProof } from "@/services/delivery/confirm.service";
import { requireDelivery } from "@/services/delivery/ready";
import { requireRider } from "@/services/delivery/rider-identity.service";

const MAX_BODY = 4 * 1024 * 1024;

export const POST = route<{ id: string }>(async (request, { id }) => {
  const viewer = await requireApiPermission("delivery.rider_only");
  await requireDelivery();
  const rider = await requireRider(viewer);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new AppError("Use a picture of up to 3 MB.", 413, "FILE_SIZE");
  const mine = await prisma.delivery.count({ where: { id, riderId: rider.id, restaurantId: rider.restaurantId, job: { leg: { in: ["PICKED_UP", "ON_THE_WAY", "ARRIVING"] } } } });
  if (!mine) throw new ForbiddenError("This delivery is not on its way with you.");
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("Choose a picture first.", 400, "FILE_MISSING");
  return saveProof({ restaurantId: rider.restaurantId, deliveryId: id, kind: z.enum(["PHOTO", "SIGNATURE"]).parse(form.get("kind")), content: Buffer.from(await file.arrayBuffer()), by: rider.name });
});
