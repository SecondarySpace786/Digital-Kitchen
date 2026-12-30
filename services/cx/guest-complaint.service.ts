import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type Complaint, type ServiceRecovery } from "@prisma/client";
import { isOpenComplaint, recoveryAction } from "@/lib/cx/complaints";
import { normalizeEmail, normalizePhone } from "@/lib/cx/recognition";
import { AppError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { GuestComplaintInput } from "@/lib/validations/guest";
import { resolveGuest, type CookieReader } from "@/services/guest.service";
import { categoriesOf, dishFacts, openComplaint } from "./complaint.service";
import { readGuestIdentity } from "./identity.service";
import { requireCx } from "./ready";

type GuestStage = "RECEIVED" | "IN_PROGRESS" | "RESOLVED";

const stageOf = (status: string): GuestStage => (!isOpenComplaint(status) ? "RESOLVED" : status === "NEW" ? "RECEIVED" : "IN_PROGRESS");

/** The only complaint fields a customer ever receives. */
export const forGuest = (row: Pick<Complaint, "id" | "reference" | "category" | "description" | "status" | "publicResponse" | "createdAt"> & { recoveries: Pick<ServiceRecovery, "type">[] }) => ({
  id: row.id,
  reference: row.reference,
  category: row.category,
  description: row.description,
  stage: stageOf(row.status),
  response: row.publicResponse,
  resolutions: row.recoveries.flatMap((r) => recoveryAction(r.type)?.label ?? []),
  createdAt: row.createdAt.toISOString(),
});

export async function submitGuestComplaint(slug: string, token: string, input: GuestComplaintInput, readCookie: CookieReader) {
  await requireCx();
  const { restaurant, table, session, guestKey, ownSessionIds, cx } = await resolveGuest(slug, token, readCookie);
  if (!cx.complaintsEnabled) throw new AppError("Complaints are switched off here. Please speak to our staff.", 403, "COMPLAINTS_DISABLED");
  if (!guestKey || !ownSessionIds.length) throw new AppError("Join or order at this table first, or call our staff.", 403, "NOT_A_GUEST");

  const id = input.requestId ? `guest-${createHash("sha256").update(`${guestKey}:${input.requestId}`).digest("hex").slice(0, 24)}` : undefined;
  const earlier = id && (await prisma.complaint.findUnique({ where: { id } }));
  if (earlier) return { id: earlier.id, reference: earlier.reference };

  const order = input.orderId
    ? await prisma.order.findFirst({ where: { id: input.orderId, diningSessionId: { in: ownSessionIds }, guestKey }, include: { items: { select: { id: true, menuItemId: true, nameSnapshot: true } }, delivery: { select: { id: true } } } })
    : null;
  if (input.orderId && !order) throw new NotFoundError("That order was not found.");
  const item = input.orderItemId ? order?.items.find((i) => i.id === input.orderItemId) : null;
  const verified = await readGuestIdentity(restaurant.id, readCookie);
  try {
    const created = await openComplaint(restaurant.id, {
      ...(id ? { id } : {}),
      title: item ? `${input.category}: ${item.nameSnapshot}` : input.category,
      category: input.category, description: input.description, source: "QR_FORM",
      contactName: input.name || verified?.name || order?.guestName || null,
      contactPhone: normalizePhone(input.phone) || null, contactEmail: verified?.email ?? (normalizeEmail(input.email) || null),
      customerId: verified?.customerId ?? null, identityVerified: !!verified?.customerId,
      tableId: table.id, zone: table.zone, sessionId: order?.diningSessionId ?? session?.id ?? ownSessionIds[0], guestKey, orderId: order?.id ?? null,
      deliveryId: order?.delivery?.id ?? null, dishName: item?.nameSnapshot ?? null,
      ...(item?.menuItemId ? await dishFacts(restaurant.id, item.menuItemId) : {}),
    }, { id: null, name: "Guest" });
    return { id: created.id, reference: created.reference };
  } catch (error) {
    // Two copies of the same tap arrived together; the other one saved it.
    if (id && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const saved = await prisma.complaint.findUniqueOrThrow({ where: { id } });
      return { id: saved.id, reference: saved.reference };
    }
    throw error;
  }
}

/**
 * Complaints this guest sent themselves. Those staff recorded, or that were found in a review,
 * are internal and are never shown or hinted at here.
 */
export async function listGuestComplaints(slug: string, token: string, readCookie: CookieReader) {
  await requireCx();
  const { restaurant, guestKey, ownSessionIds, cx } = await resolveGuest(slug, token, readCookie);
  const verified = await readGuestIdentity(restaurant.id, readCookie);
  const mine: Prisma.ComplaintWhereInput[] = [
    ...(guestKey && ownSessionIds.length ? [{ guestKey, sessionId: { in: ownSessionIds } }] : []),
    ...(verified?.customerId ? [{ customerId: verified.customerId, identityVerified: true }] : []),
  ];
  const rows = mine.length
    ? await prisma.complaint.findMany({
        where: { restaurantId: restaurant.id, source: "QR_FORM", createdById: null, OR: mine }, orderBy: { createdAt: "desc" }, take: 20,
        include: { recoveries: { where: { status: { in: ["APPROVED", "COMPLETED"] } }, select: { type: true } } },
      })
    : [];
  return { enabled: cx.complaintsEnabled, categories: await categoriesOf(restaurant.id), complaints: rows.map(forGuest) };
}
