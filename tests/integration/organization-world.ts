import { createHmac, randomUUID } from "node:crypto";
import type { UserRole } from "@prisma/client";
import { normalizePhone } from "@/lib/cx/recognition";
import { prisma } from "@/lib/prisma";
import { loadStaff } from "@/lib/viewer";
import { confirmCode } from "@/services/cx/identity.service";
import { RESOURCES } from "@/services/organization";
import { resolveSeat } from "@/services/organization/access.service";
import { organizationActor, type OrgActor } from "@/services/organization/context";
import { createOrganization } from "@/services/organization/setup.service";
import { purchasesResource } from "@/services/inventory/purchasing.service";
import { createWorkspace, removeWorkspace } from "./fixture";

const made = { organizations: [] as string[], restaurants: [] as string[] };

/** Signs somebody in the way a request does, in the branch they ask for. */
export const signIn = async (userId: string, branchId: string | null = null): Promise<OrgActor> => organizationActor(await sessionOf(userId, branchId));

/** The session of somebody in one branch, for the screens of that branch. */
export async function sessionOf(userId: string, branchId: string | null = null): Promise<Parameters<typeof organizationActor>[0]> {
  const [user, staff] = [await prisma.user.findUniqueOrThrow({ where: { id: userId } }), (await loadStaff(userId))!];
  const { seat, refused } = await resolveSeat(staff, branchId);
  if (!seat || refused) throw new Error("REFUSED");
  return {
    ...seat.access, userId, email: user.email, name: user.name, authMode: "traditional", authAt: Date.now(),
    restaurantId: seat.restaurant.id, restaurantSlug: seat.restaurant.slug, restaurantName: seat.restaurant.name,
    organizationId: seat.organizationId, org: seat.org, branchKind: seat.branchKind, readOnly: seat.readOnly,
  } as never;
}

export const act = async <T = unknown>(actor: OrgActor, resource: string, action: string, data: unknown) => RESOURCES[resource].actions![action].run(actor, data) as Promise<T>;
export const read = <T = Record<string, unknown>>(actor: OrgActor, resource: string, query = "") => RESOURCES[resource].read(actor, new URLSearchParams(query)) as Promise<T>;

export async function createOrg(tag: string) {
  const unique = `${tag}-${randomUUID().slice(0, 6)}`;
  const { restaurant, owner } = await createWorkspace(prisma, unique);
  await prisma.$transaction((tx) => createOrganization(tx, restaurant, owner.id));
  const organizationId = `org_${restaurant.id}`;
  made.organizations.push(organizationId);
  made.restaurants.push(restaurant.id);
  return { restaurant, owner, organizationId, actor: await signIn(owner.id) };
}

const base = (code: string, name: string) => ({ name, code, city: name, timezone: "Asia/Karachi", taxRate: 0, serviceChargeRate: 0 });

export async function addBranch(actor: OrgActor, name: string, code: string, extra: Record<string, unknown> = {}) {
  const { id } = await act<{ id: string }>(actor, "branches", "create", { ...base(code, name), slug: `${code.toLowerCase()}-${randomUUID().slice(0, 6)}`, ...extra });
  made.restaurants.push(id);
  return id;
}

export async function addPerson(restaurantId: string, name: string, role: UserRole) {
  return prisma.user.create({ data: { restaurantId, name, role, passwordHash: "x", email: `${name.toLowerCase().replace(/\W/g, "")}-${randomUUID().slice(0, 8)}@example.test`, employeeCode: `E-${randomUUID().slice(0, 6)}` } });
}

export async function clearOrgs() {
  await prisma.organization.deleteMany({ where: { id: { in: made.organizations } } });
  for (const id of made.restaurants) await removeWorkspace(prisma, id);
  await prisma.restaurant.deleteMany({ where: { id: { in: made.restaurants } } });
}

/** Types the code that was sent to this phone or email. `signedInAs` is the customer this browser is signed in as already. */
export async function prove(restaurantId: string, channel: "PHONE" | "EMAIL", contact: string, signedInAs?: string) {
  const clean = channel === "PHONE" ? normalizePhone(contact) : contact;
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET!;
  await prisma.contactVerification.create({ data: { restaurantId, channel, contact: clean, codeHash: createHmac("sha256", secret).update(`${restaurantId}:${clean}:123456`).digest("hex"), expiresAt: new Date(Date.now() + 60_000) } });
  return confirmCode(restaurantId, { action: "confirm", channel, contact: clean, code: "123456", remember: true }, signedInAs);
}

export interface Sale { total: number; at?: Date; dish?: { id: string; name: string }; customerId?: string; discount?: number; type?: "DINE_IN" | "TAKEAWAY" | "DELIVERY"; status?: "COMPLETED" | "CANCELLED" | "PREPARING"; kitchenMinutes?: number }
let sequence = 0;

/** An order in the state the figures read: paid and served unless asked otherwise. */
export async function sell(restaurantId: string, sale: Sale) {
  const at = sale.at ?? new Date(), status = sale.status ?? "COMPLETED", done = status === "COMPLETED", discount = sale.discount ?? 0;
  return prisma.order.create({
    data: {
      restaurantId, orderNumber: `T-${++sequence}-${randomUUID().slice(0, 4)}`, status, orderType: sale.type ?? "TAKEAWAY", customerId: sale.customerId, subtotal: sale.total + discount, discountAmount: discount, totalAmount: sale.total, createdAt: at,
      approvedAt: at, readyAt: done ? new Date(at.getTime() + (sale.kitchenMinutes ?? 10) * 60_000) : null, servedAt: done ? at : null, completedAt: done ? at : null,
      items: { create: [{ menuItemId: sale.dish?.id, nameSnapshot: sale.dish?.name ?? "Dish", unitPrice: sale.total + discount, quantity: 1, status: done ? "SERVED" : "PENDING" }] },
      ...(done ? { payments: { create: [{ restaurantId, amount: sale.total, totalPaid: sale.total, method: "CASH", status: "SUCCEEDED", createdAt: at }] } } : {}),
    },
  });
}

/** The inventory screens of one branch, as an owner uses them. */
export const inventoryResources = {
  purchases: (restaurantId: string, actor: OrgActor, name: string, data: unknown) =>
    purchasesResource.actions![name].run({ userId: actor.userId, name: actor.name, restaurantId, role: "OWNER", permissions: {} } as never, data),
};
