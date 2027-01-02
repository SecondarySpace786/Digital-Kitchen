import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, UserRole } from "@prisma/client";
import { isPinAuthMode } from "@/lib/auth-mode";
import { presentEntities } from "@/lib/backup/database";
import { DEMO_EMAIL_DOMAIN, DEMO_RESTAURANT_NAME, demoPhone, isDemoGenerationAllowed } from "@/lib/demo/config";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assistantReady } from "@/services/ai/ready";
import type { TenantSession } from "@/types";
import { cxReady } from "@/services/cx/ready";
import { deliveryReady } from "@/services/delivery/ready";
import { loyaltyReady } from "@/services/loyalty/ready";
import { organizationReadyIn } from "@/services/organization/ready";
import { createOrganization } from "@/services/organization/setup.service";

export const DEMO_ROLES: UserRole[] = ["OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER", "RECEPTIONIST", "RIDER", "CLEANING", "ACCOUNTANT"];

export const accountId = (restaurantId: string, role: UserRole) => `${restaurantId}_${role.toLowerCase()}`;

const roleName = (role: UserRole) => `Demo ${role[0]}${role.slice(1).toLowerCase()}`;

export function assertDemoEnabled() {
  if (!isDemoGenerationAllowed()) throw new ForbiddenError('Demo mode is off. Set DEMO_MODE_ENABLED="true" to allow it.');
  if (isPinAuthMode()) throw new ForbiddenError("Demo mode needs account sign-in, not the development PIN.");
}

/** Null for every ordinary restaurant, including before the demo tables are applied. A demo branch answers with the main workspace. */
export async function workspaceOf(restaurantId: string) {
  const own = (await isDemoRestaurant(restaurantId)) ? await prisma.demoWorkspace.findUnique({ where: { restaurantId } }) : null;
  return own?.ownerId.includes("/") ? prisma.demoWorkspace.findUnique({ where: { ownerId: own.ownerId.split("/")[0] } }) : own;
}

export async function organizationOf(restaurantId: string, db: Prisma.TransactionClient = prisma) {
  if (!(await organizationReadyIn(db))) return null;
  return (await db.branch.findUnique({ where: { restaurantId }, select: { organizationId: true } }))?.organizationId ?? null;
}

/**
 * Which demo workspace the signed-in owner may control. The restaurant id always
 * comes from the DemoWorkspace table, never from the request.
 */
export async function demoScope(session: TenantSession & { restaurantId: string }) {
  assertDemoEnabled();
  if (session.role !== "OWNER" || session.previewLabel) throw new ForbiddenError("Only the owner can manage the demo.");
  const current = await workspaceOf(session.restaurantId);
  if (current) return { inDemo: true, ownerId: current.ownerId, workspace: current };
  const workspace = await prisma.demoWorkspace.findUnique({ where: { ownerId: session.userId } });
  return { inDemo: false, ownerId: session.userId, workspace };
}

/** Something to practise with on the SEO screen: a few checks are left open on purpose. */
const DEMO_SEO = { cuisines: ["Pakistani", "BBQ", "Fast Food"], city: "Gujrat", area: "Demo Town" };

/** Restaurant profile and module settings, restored on every reset. */
export async function applyProfile(tx: Prisma.TransactionClient, restaurantId: string, name = DEMO_RESTAURANT_NAME) {
  await tx.restaurant.update({
    where: { id: restaurantId },
    data: {
      name,
      description: "A fictional Pakistani restaurant for testing TableOS. No real customers, staff or money.",
      logoUrl: "/demo/logo.svg",
      coverImageUrl: "/demo/cover.svg",
      phone: demoPhone(1),
      email: `hello${DEMO_EMAIL_DOMAIN}`,
      address: "12 Example Road, Demo Town, Gujrat (fictional)",
      currency: "PKR",
      timezone: "Asia/Karachi",
      openingTime: "09:00",
      closingTime: "23:59",
      openingDays: "Mon - Sun",
      wifiSsid: "Demo-Guest",
      wifiPassword: "not-a-real-password",
      taxRate: 5,
      serviceChargeRate: 2.5,
      taxLabel: "GST",
      receiptFooterNote: "DEMO receipt - no money changed hands.",
      whatsappAlertPhone: demoPhone(2),
      acceptedPaymentMethods: ["CASH", "CARD", "JAZZCASH", "EASYPAISA", "BANK_TRANSFER"],
      bankAccountTitle: "Demo Restaurant (not a real account)",
      tableAccessMode: "OPEN",
      pinDevicesOnly: false,
      idleLockMinutes: 0,
      maxBookingPartySize: 12,
      onlineBookingEnabled: true,
      waitlistEnabled: true,
      alertThresholds: { seo: DEMO_SEO },
    },
  });
  const delivery = { isEnabled: true, defaultFee: 150, minOrderAmount: 500, freeDeliveryThreshold: 2500, estimatedMinutes: 35, availableHours: "9:00 AM - 11:59 PM" };
  await tx.deliverySettings.upsert({ where: { restaurantId }, create: { restaurantId, ...delivery }, update: delivery });
}

/** One sign-in per role. They have no password: entry is only through the owner's switch. */
export async function ensureAccounts(tx: Prisma.TransactionClient, restaurantId: string, place?: string) {
  for (const [index, role] of DEMO_ROLES.entries()) {
    const data = {
      name: place ? `${roleName(role)}, ${place}` : roleName(role),
      role,
      isActive: true,
      passwordHash: "disabled",
      pinHash: null,
      permissionOverrides: {},
      customRoleId: null,
      mustChangeCredential: false,
      employeeCode: `EMP-${String(index + 1).padStart(3, "0")}`,
    };
    await tx.user.upsert({
      where: { id: accountId(restaurantId, role) },
      create: { id: accountId(restaurantId, role), restaurantId, email: `${role.toLowerCase()}.${restaurantId}${DEMO_EMAIL_DOMAIN}`, ...data },
      update: data,
    });
  }
}

export async function createWorkspace(ownerId: string) {
  assertDemoEnabled();
  const existing = await prisma.demoWorkspace.findUnique({ where: { ownerId } });
  if (existing) return existing;

  return prisma.$transaction(
    async (tx) => {
      const { id } = await tx.restaurant.create({
        data: { name: DEMO_RESTAURANT_NAME, slug: `demo-${randomBytes(5).toString("hex")}` },
      });
      const workspace = await tx.demoWorkspace.create({
        data: { restaurantId: id, ownerId, seed: "tableos-demo" },
      });
      await applyProfile(tx, id);
      await ensureAccounts(tx, id);
      const restaurant = await tx.restaurant.findUniqueOrThrow({ where: { id } });
      await createOrganization(tx, restaurant, accountId(id, "OWNER"));
      return workspace;
    },
    { timeout: 60_000, maxWait: 15_000 }
  );
}

/** Removes the demo branches, and everything that only exists between branches. The main branch stays alone, as before. */
export async function clearNetwork(tx: Prisma.TransactionClient, mainId: string) {
  const organizationId = await organizationOf(mainId, tx);
  if (!organizationId) return;
  const where = { organizationId };
  for (const table of [tx.stockTransfer, tx.purchaseRequest, tx.branchFundsTransfer, tx.branchEntry, tx.sharedRecord, tx.menuUpdate, tx.organizationCustomer, tx.organizationAlert, tx.staffMove, tx.organizationEvent] as { deleteMany(args: object): Promise<unknown> }[]) await table.deleteMany({ where });
  const branches = await tx.branch.findMany({ where: { organizationId, isMain: false }, select: { restaurantId: true } });
  for (const { restaurantId } of branches) {
    await wipeWorkspace(tx, restaurantId);
    await tx.user.deleteMany({ where: { restaurantId } });
    await tx.restaurant.delete({ where: { id: restaurantId } });
  }
  await tx.organization.update({ where: { id: organizationId }, data: { settings: {} } });
}

/**
 * Deletes every record of a demo workspace except its profile and role sign-ins.
 * The backup registry lists each tenant table with parents first, so deleting in
 * reverse never breaks a relation.
 */
export async function wipeWorkspace(tx: Prisma.TransactionClient, restaurantId: string) {
  // Checked inside the transaction: nothing without a workspace row is ever wiped.
  const workspace = await tx.demoWorkspace.findUnique({ where: { restaurantId } });
  if (!workspace) throw new NotFoundError("Demo workspace not found.");
  // Branches trade with the main one, so they cannot outlive its records.
  if (!workspace.ownerId.includes("/")) await clearNetwork(tx, restaurantId);
  const accounts = DEMO_ROLES.map((role) => accountId(restaurantId, role));
  for (const spec of (await presentEntities(tx)).reverse()) {
    if (spec.model === "Restaurant") continue;
    const delegate = (tx as unknown as Record<string, { deleteMany(args: object): Promise<unknown> }>)[
      spec.model[0].toLowerCase() + spec.model.slice(1)
    ];
    const scope = spec.scope(restaurantId);
    await delegate.deleteMany({ where: spec.model === "User" ? { ...scope, id: { notIn: accounts } } : scope });
  }
  await tx.demoMessage.deleteMany({ where: { restaurantId } });
  if (await cxReady()) {
    await tx.contactVerification.deleteMany({ where: { restaurantId } });
    await tx.customerSession.deleteMany({ where: { restaurantId } });
    await tx.customerRecognition.deleteMany({ where: { restaurantId } });
    await tx.staffAlert.deleteMany({ where: { restaurantId } });
  }
  if (await deliveryReady()) {
    for (const table of [tx.demoRides, tx.riderLocation, tx.deliveryTrackPoint, tx.deliveryCode] as { deleteMany(args: object): Promise<unknown> }[]) await table.deleteMany({ where: { restaurantId } });
  }
  if (await loyaltyReady()) await tx.loyaltyJob.deleteMany({ where: { restaurantId } });
  if (await assistantReady()) for (const table of [tx.aiConversation, tx.aiAction] as { deleteMany(args: object): Promise<unknown> }[]) await table.deleteMany({ where: { restaurantId } });
  await applyProfile(tx, restaurantId);
  await ensureAccounts(tx, restaurantId);
}
