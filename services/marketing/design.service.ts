import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError, NotFoundError } from "@/lib/errors";
import { isWorkspaceImage, loadReferenceImage } from "@/lib/marketing/image-source";
import { storeGeneratedImage } from "@/lib/marketing/image-store";
import type { DesignData } from "@/lib/marketing/studio";
import { prisma } from "@/lib/prisma";
import type { MarketingActor } from "./context";

export const listDesigns = (restaurantId: string) =>
  prisma.marketingDesign.findMany({ where: { restaurantId }, orderBy: { updatedAt: "desc" }, take: 100 });

export async function getDesign(restaurantId: string, id: string) {
  const design = await prisma.marketingDesign.findFirst({ where: { id, restaurantId } });
  if (!design) throw new NotFoundError("Design not found.");
  return design;
}

/** Only stored addresses reach the database; an image still held by the browser is uploaded first. */
async function storedUrl(url: string | null, restaurantId: string, current: string | null) {
  // A restored design may point at the folder of the workspace it came from.
  if (!url || url === current) return url;
  if (!url.startsWith("data:")) {
    if (!isWorkspaceImage(url, restaurantId)) throw new AppError("That image does not belong to this workspace.", 400);
    return url;
  }
  const stored = await storeGeneratedImage(await loadReferenceImage(url, restaurantId), restaurantId);
  if (stored.warning) throw new AppError("The image could not be uploaded, so the design was not saved.", 502, "STORAGE_FAILED");
  return stored.url;
}

export async function saveDesign(
  actor: MarketingActor,
  input: { id?: string; name: string; data: DesignData; imageUrl: string | null },
) {
  const current = input.id ? (await getDesign(actor.restaurantId, input.id)).imageUrl : null;
  const imageUrl = await storedUrl(input.imageUrl, actor.restaurantId, current);
  const values = { name: input.name, imageUrl, data: input.data as unknown as Prisma.InputJsonValue };
  if (!input.id) {
    return prisma.marketingDesign.create({ data: { ...values, restaurantId: actor.restaurantId, createdByName: actor.name } });
  }
  return prisma.marketingDesign.update({ where: { id: input.id }, data: values });
}

export async function deleteDesign(restaurantId: string, id: string) {
  await getDesign(restaurantId, id);
  // The image file stays: other designs and past posts may still use it.
  await prisma.marketingDesign.delete({ where: { id } });
}
