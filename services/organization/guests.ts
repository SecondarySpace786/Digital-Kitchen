import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { organizationReady } from "./ready";

/** Guests can find these places. Warehouses and branches that have not opened yet stay hidden. */
export async function forGuests(): Promise<Pick<Prisma.RestaurantWhereInput, "NOT">> {
  return (await organizationReady()) ? { NOT: { branch: { is: { OR: [{ kind: "WAREHOUSE" }, { status: "SCHEDULED" }] } } } } : {};
}

/** Refuses an order, booking or delivery while the branch is closed for now. */
export async function assertOpenForGuests(restaurantId: string) {
  if (!(await organizationReady())) return;
  const branch = await prisma.branch.findUnique({ where: { restaurantId }, select: { kind: true, status: true, statusNote: true } });
  if (!branch || (branch.kind === "BRANCH" && branch.status === "ACTIVE")) return;
  const text = branch.status === "SCHEDULED" ? "This branch has not opened yet." : "This branch is closed for now.";
  throw new AppError(branch.statusNote && branch.status === "CLOSED" ? `${text} ${branch.statusNote}` : text, 409, "BRANCH_CLOSED");
}
