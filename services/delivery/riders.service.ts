import "server-only";
import type { Prisma, RiderProfile } from "@prisma/client";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { can } from "@/lib/access";
import { summarizeDeliveries } from "@/lib/delivery/stats";
import { PAY_MODELS, type PayModel } from "@/lib/delivery/money";
import { contactEmail, parseWorkProfile } from "@/lib/employee";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import type { Actor as StaffViewer } from "@/lib/staff-guard";
import { normalizePhone } from "@/lib/cx/recognition";
import { employeeDocumentSchema, passwordSchema, pinSchema } from "@/lib/validations/employee";
import { deliveryFacts } from "./analytics.service";
import { cashBalances } from "./cash.service";
import { readRules } from "./config.service";
import { riderSpot } from "./dispatch.service";
import { activeJobs } from "./job.service";
import { adoptRiders } from "./rider-identity.service";
import { chooseStatus, releaseRider, RIDER_CHOICES } from "./rider-status.service";
import { settlementView } from "./settlement.service";

const text = (max: number) => z.string().trim().max(max).default("");
const optionalDate = z.union([z.literal(""), z.iso.date("Choose a date.")]).default("");
const money = z.coerce.number().min(0).max(10_000_000).default(0);
const optionalMoney = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().positive().max(10_000_000).nullable());

export const EMPLOYMENT = ["FULL_TIME", "PART_TIME", "CONTRACT", "PER_DELIVERY"] as const;

export const riderInput = z.object({
  name: z.string().trim().min(2, "Enter the rider's name.").max(80),
  phone: z.string().trim().min(6, "Enter a phone number.").max(30).transform((raw, ctx) => {
    const phone = normalizePhone(raw);
    if (phone) return phone.startsWith("+") ? phone : `+${phone}`;
    ctx.addIssue({ code: "custom", message: "Enter a valid phone number." });
    return z.NEVER;
  }),
  email: z.union([z.literal(""), z.email("Enter a valid email.").max(200)]).default(""),
  photoUrl: z.union([z.literal(""), z.string().startsWith("/").max(500), z.url().max(500)]).default(""),
  address: text(200), joinedAt: optionalDate, whatsapp: text(30), emergencyName: text(80), emergencyPhone: text(30),
  vehicleType: z.string().trim().min(2, "Enter the vehicle type.").max(40).default("Motorcycle"),
  vehicleReg: text(40), vehicleModel: text(60), vehicleColor: text(30), licenceNumber: text(40), licenceExpiry: optionalDate, vehicleExpiry: optionalDate,
  employment: z.enum(EMPLOYMENT).default("FULL_TIME"),
  payModel: z.enum(Object.keys(PAY_MODELS) as [PayModel, ...PayModel[]]).default("PER_DELIVERY"),
  monthlySalary: money, perDelivery: money, perKm: money, includedKm: z.coerce.number().min(0).max(500).default(0), feePercent: z.coerce.number().min(0).max(100).default(0),
  cashLimit: optionalMoney.default(null), maxActive: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().int().min(1).max(20).nullable()).default(null),
  zoneIds: z.array(z.string().max(64)).max(100).default([]),
});
export const newRiderInput = riderInput.extend({
  /** An existing rider account to use instead of making a new one. */
  userId: z.string().max(64).nullable().default(null),
  pin: pinSchema.nullable().default(null),
  password: passwordSchema.nullable().default(null),
});
export type RiderInput = z.infer<typeof riderInput>;

export const riderChangeInput = z.discriminatedUnion("action", [
  riderInput.extend({ action: z.literal("save") }),
  z.object({ action: z.literal("status"), status: z.enum(RIDER_CHOICES) }),
  z.object({ action: z.literal("link"), userId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("documents"), documents: z.array(employeeDocumentSchema).max(20) }),
  z.object({ action: z.literal("deactivate") }),
  z.object({ action: z.literal("reactivate") }),
]);

const date = (value: string) => (value ? new Date(`${value}T00:00:00Z`) : null);

function profileData(input: RiderInput, zoneIds: string[]) {
  return {
    whatsapp: input.whatsapp || null, emergencyName: input.emergencyName || null, emergencyPhone: input.emergencyPhone || null, vehicleModel: input.vehicleModel || null, vehicleColor: input.vehicleColor || null,
    licenceNumber: input.licenceNumber || null, licenceExpiry: date(input.licenceExpiry), vehicleExpiry: date(input.vehicleExpiry), employment: input.employment, payModel: input.payModel,
    monthlySalary: input.monthlySalary, perDelivery: input.perDelivery, perKm: input.perKm, includedKm: input.includedKm, feePercent: input.feePercent, cashLimit: input.cashLimit, maxActive: input.maxActive, zoneIds,
  };
}

const ownZones = async (restaurantId: string, ids: string[]) =>
  ids.length ? (await prisma.deliveryZone.findMany({ where: { restaurantId, id: { in: ids } }, select: { id: true } })).map((z) => z.id) : [];

const assertMayEdit = (viewer: StaffViewer) => {
  if (!can(viewer, "delivery.approve")) throw new ForbiddenError("Only a manager can change riders.");
};

/** One person, one account: the rider record is created together with, or attached to, a staff account. */
export async function addRider(viewer: StaffViewer, input: z.infer<typeof newRiderInput>) {
  assertMayEdit(viewer);
  if (!can(viewer, "staff.manage")) throw new ForbiddenError("Adding a rider also adds a staff account. Ask someone who manages the team.");
  const { restaurantId } = viewer;
  const staff = await import("@/services/staff.service");
  let userId = input.userId;
  if (userId) {
    const user = await prisma.user.findFirst({ where: { id: userId, restaurantId, role: "RIDER", isActive: true }, select: { riderProfile: { select: { id: true } } } });
    if (!user) throw new NotFoundError("Choose an active staff member with the Rider role.");
    if (user.riderProfile) throw new ConflictError("This staff member is already a rider.");
    await staff.updateStaffMember(viewer, userId, { name: input.name, phone: input.phone, riderCode: "new" });
  } else {
    if (!input.pin && !input.password) throw new AppError("Set a PIN or a password so the rider can sign in.", 400, "CREDENTIAL_NEEDED");
    const same = await prisma.deliveryRider.findFirst({ where: { restaurantId, phone: input.phone, isActive: true }, select: { name: true } });
    if (same) throw new ConflictError(`${same.name} already uses this phone number.`);
    const { member } = await staff.createStaffMember(viewer, {
      name: input.name, email: input.email, phone: input.phone, avatarUrl: input.photoUrl.startsWith("http") ? input.photoUrl : "", joinedAt: input.joinedAt, address: input.address, role: "RIDER", customRoleId: null,
      permissionOverrides: null, tableIds: [], zones: [], stationIds: [], riderCode: "new", schedule: null, pin: input.pin, password: input.password, mustChangeCredential: true, status: "ACTIVE", sendInvite: false,
    });
    userId = member.id;
  }
  const profile = await prisma.riderProfile.findUnique({ where: { userId }, select: { riderId: true } });
  if (!profile) throw new AppError("The rider record was not created. Please try again.", 500);
  await saveRider(viewer, profile.riderId, input);
  return { id: profile.riderId };
}

async function find(restaurantId: string, id: string) {
  await adoptRiders(restaurantId);
  const rider = await prisma.deliveryRider.findFirst({ where: { id, restaurantId }, include: { profile: { include: { user: { select: { id: true, name: true, phone: true, email: true, workProfile: true } } } }, location: true } });
  if (!rider?.profile) throw new NotFoundError("Rider not found.");
  return { ...rider, profile: rider.profile };
}

async function saveRider(viewer: StaffViewer, id: string, input: RiderInput) {
  const { restaurantId } = viewer;
  const rider = await find(restaurantId, id);
  const user = rider.profile.user;
  if (user) {
    const { updateStaffMember } = await import("@/services/staff.service");
    await updateStaffMember(viewer, user.id, { name: input.name, phone: input.phone, email: input.email || undefined, joinedAt: input.joinedAt, address: input.address, ...(input.photoUrl.startsWith("http") ? { avatarUrl: input.photoUrl } : {}) });
  }
  const zoneIds = await ownZones(restaurantId, input.zoneIds);
  await prisma.$transaction(async (tx) => {
    await tx.deliveryRider.update({ where: { id }, data: { name: input.name, phone: input.phone, photoUrl: input.photoUrl || null, vehicleType: input.vehicleType, vehicleReg: input.vehicleReg || null, ...(input.joinedAt ? { joinedAt: date(input.joinedAt)! } : {}) } });
    await tx.riderProfile.update({ where: { riderId: id }, data: profileData(input, zoneIds) });
    await recordStaffActivitySafe(tx, { restaurantId, userId: viewer.userId, action: `Saved rider ${input.name}`, entityType: "DeliveryRider", entityId: id });
  });
}

export async function changeRider(viewer: StaffViewer, id: string, input: z.infer<typeof riderChangeInput>) {
  const { restaurantId } = viewer;
  if (input.action === "status") {
    if (!can(viewer, "delivery.manage")) throw new ForbiddenError();
    await find(restaurantId, id);
    return chooseStatus(restaurantId, id, input.status);
  }
  assertMayEdit(viewer);
  if (input.action === "save") return saveRider(viewer, id, input);
  const rider = await find(restaurantId, id);
  const staff = await import("@/services/staff.service");
  switch (input.action) {
    case "link": {
      if (rider.profile.userId) throw new ConflictError("This rider already has a staff account.");
      await staff.updateStaffMember(viewer, input.userId, { riderCode: rider.riderCode });
      return;
    }
    case "documents":
      if (!rider.profile.userId) throw new ConflictError("Link a staff account first. Documents are kept with the employee.");
      if (input.documents.some((d) => !d.publicId.startsWith(`local-doc:${restaurantId}/`) && !d.publicId.startsWith(`tableos/${restaurantId}/employee-docs/`))) throw new ForbiddenError("This document belongs to another restaurant.");
      await staff.updateStaffMember(viewer, rider.profile.userId, { documents: input.documents });
      return;
    case "deactivate":
      if (rider.profile.userId) await staff.setStaffActive(viewer, rider.profile.userId, false);
      else await releaseRider(restaurantId, id, { id: viewer.userId, name: viewer.name });
      return;
    case "reactivate":
      if (rider.profile.userId) await staff.setStaffActive(viewer, rider.profile.userId, true);
      else await prisma.deliveryRider.update({ where: { id }, data: { isActive: true } });
  }
}

const DAY = 86_400_000;
const expiring = (at: Date | null, now = Date.now()) => (!at ? null : at.getTime() < now ? "EXPIRED" : at.getTime() < now + 30 * DAY ? "SOON" : null);

export async function listRiders(restaurantId: string) {
  await adoptRiders(restaurantId);
  const rules = await readRules(restaurantId);
  const today = new Date(Date.now() - DAY);
  const [riders, cash, jobs, done, unlinked] = await Promise.all([
    prisma.deliveryRider.findMany({ where: { restaurantId }, include: { location: true, profile: { include: { user: { select: { id: true, employeeCode: true, avatarUrl: true, shifts: { where: { clockOutAt: null }, select: { clockInAt: true }, take: 1 } } } } } }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    cashBalances(prisma, restaurantId),
    prisma.deliveryJob.findMany({ where: { restaurantId, closedAt: null, riderStep: { not: "NONE" }, leg: { notIn: ["DELIVERED", "CANCELLED", "RETURNED"] }, delivery: { riderId: { not: null }, order: { status: { not: "CANCELLED" } } } }, select: { delivery: { select: { riderId: true } } } }),
    prisma.delivery.groupBy({ by: ["riderId"], where: { restaurantId, riderId: { not: null }, job: { leg: "DELIVERED", deliveredAt: { gte: today } } }, _count: true }),
    prisma.user.findMany({ where: { restaurantId, role: "RIDER", isActive: true, riderProfile: null }, select: { id: true, name: true, phone: true, employeeCode: true } }),
  ]);
  return {
    currency: rules.currency, zones: rules.zones.map((z) => ({ id: z.id, name: z.name })), unlinked, defaultLimit: rules.settings.assignment.maxActive, cashLimit: rules.settings.money.cashLimit,
    riders: riders.map((r) => ({
      id: r.id, code: r.riderCode, name: r.name, phone: r.phone, photo: r.photoUrl ?? r.profile?.user?.avatarUrl ?? null, vehicle: [r.profile?.vehicleColor, r.profile?.vehicleModel ?? r.vehicleType].filter(Boolean).join(" "), plate: r.vehicleReg, isActive: r.isActive,
      status: r.profile?.status ?? "OFFLINE", employeeId: r.profile?.user?.employeeCode ?? null, linked: !!r.profile?.userId, onShift: !!r.profile?.user?.shifts.length, sharing: !!r.profile?.sharingSince, spot: riderSpot(r.location, rules.settings.gps.freshSeconds),
      active: jobs.filter((j) => j.delivery.riderId === r.id).length, limit: r.profile?.maxActive ?? rules.settings.assignment.maxActive, cash: cash.get(r.id) ?? 0, deliveredToday: done.find((d) => d.riderId === r.id)?._count ?? 0,
      papers: [expiring(r.profile?.licenceExpiry ?? null), expiring(r.profile?.vehicleExpiry ?? null)].includes("EXPIRED") ? "EXPIRED" : [expiring(r.profile?.licenceExpiry ?? null), expiring(r.profile?.vehicleExpiry ?? null)].includes("SOON") ? "SOON" : null,
    })),
  };
}
export type RiderList = Awaited<ReturnType<typeof listRiders>>;
export type RiderRow = RiderList["riders"][number];

const iso = (at: Date | null) => at?.toISOString().slice(0, 10) ?? "";
export const payView = (p: RiderProfile) => ({
  payModel: p.payModel, monthlySalary: Number(p.monthlySalary), perDelivery: Number(p.perDelivery), perKm: Number(p.perKm), includedKm: Number(p.includedKm), feePercent: Number(p.feePercent), cashLimit: p.cashLimit === null ? null : Number(p.cashLimit), maxActive: p.maxActive,
});

/** Money and work of one rider over the last 30 days. */
export async function riderFigures(restaurantId: string, riderId: string) {
  const facts = await deliveryFacts(restaurantId, { start: new Date(Date.now() - 30 * DAY), end: new Date(Date.now() + DAY) }, riderId);
  const [cash, open] = await Promise.all([cashBalances(prisma, restaurantId, riderId), prisma.riderEarning.groupBy({ by: ["kind"], where: { riderId, status: "PENDING" }, _sum: { amount: true } })]);
  return { summary: summarizeDeliveries(facts), cash: cash.get(riderId) ?? 0, owed: sumMoney(open.map((o) => (o.kind === "DEDUCTION" ? -Math.abs(Number(o._sum.amount)) : Number(o._sum.amount)))) };
}

export async function getRider(viewer: StaffViewer, id: string) {
  const { restaurantId } = viewer;
  const rider = await find(restaurantId, id);
  const { profile } = rider;
  const user = profile.userId ? await prisma.user.findUnique({ where: { id: profile.userId }, select: { id: true, email: true, employeeCode: true, address: true, joinedAt: true, workProfile: true, lastLoginAt: true, shifts: { orderBy: { clockInAt: "desc" }, take: 10, select: { id: true, clockInAt: true, clockOutAt: true, totalMinutes: true } } } }) : null;
  const [figures, jobs, recent, settlements] = await Promise.all([
    riderFigures(restaurantId, id), activeJobs(prisma, id),
    prisma.delivery.findMany({ where: { restaurantId, riderId: id }, orderBy: { createdAt: "desc" }, take: 15, select: { id: true, deliveryCode: true, createdAt: true, customerName: true, job: { select: { leg: true, zoneName: true, deliveredAt: true } }, order: { select: { orderNumber: true, totalAmount: true } } } }),
    can(viewer, "delivery.settle") ? prisma.riderSettlement.findMany({ where: { riderId: id }, orderBy: { createdAt: "desc" }, take: 10 }) : [],
  ]);
  const personal = can(viewer, "delivery.approve");
  return {
    id, code: rider.riderCode, name: rider.name, phone: rider.phone, photoUrl: rider.photoUrl ?? "", isActive: rider.isActive, status: profile.status, statusSince: profile.statusSince.toISOString(), linked: !!profile.userId,
    vehicleType: rider.vehicleType, vehicleReg: rider.vehicleReg ?? "", vehicleModel: profile.vehicleModel ?? "", vehicleColor: profile.vehicleColor ?? "", zoneIds: profile.zoneIds, whatsapp: profile.whatsapp ?? "", employment: profile.employment, employeeId: user?.employeeCode ?? null,
    ...(personal ? payView(profile) : { ...payView(profile), payModel: "", monthlySalary: 0, perDelivery: 0, perKm: 0, includedKm: 0, feePercent: 0 }),
    /** Private details, for managers only. */
    personal: personal ? {
      email: user ? (contactEmail(user.email) ?? "") : "", address: user?.address ?? "", joinedAt: iso(user?.joinedAt ?? rider.joinedAt), emergencyName: profile.emergencyName ?? "", emergencyPhone: profile.emergencyPhone ?? "",
      licenceNumber: profile.licenceNumber ?? "", licenceExpiry: iso(profile.licenceExpiry), vehicleExpiry: iso(profile.vehicleExpiry), documents: user ? parseWorkProfile(user.workProfile).documents : [], lastLoginAt: user?.lastLoginAt?.toISOString() ?? null,
    } : null,
    licence: expiring(profile.licenceExpiry), vehiclePapers: expiring(profile.vehicleExpiry),
    active: jobs.length, ...figures, owed: personal ? figures.owed : null, shifts: (personal ? user?.shifts : null)?.map((s) => ({ id: s.id, from: s.clockInAt.toISOString(), to: s.clockOutAt?.toISOString() ?? null, minutes: s.totalMinutes })) ?? [],
    recent: recent.map((d) => ({ id: d.id, code: d.deliveryCode, orderNumber: d.order.orderNumber, customer: d.customerName, leg: d.job?.leg ?? "WAITING", zone: d.job?.zoneName ?? null, total: Number(d.order.totalAmount), at: (d.job?.deliveredAt ?? d.createdAt).toISOString() })),
    settlements: settlements.map((s) => settlementView(s)),
  };
}
export type RiderDetails = Awaited<ReturnType<typeof getRider>>;

/** Keeps the rider record in step with the staff account behind it. Called whenever that account changes. */
export async function syncRiderAccount(restaurantId: string, userId: string, db: Prisma.TransactionClient = prisma) {
  const user = await db.user.findFirst({ where: { id: userId, restaurantId }, select: { name: true, phone: true, role: true, workProfile: true, employeeCode: true, riderProfile: { select: { riderId: true, rider: { select: { riderCode: true } } } } } });
  if (!user) return;
  await adoptRiders(restaurantId, db);
  const code = user.role === "RIDER" ? (parseWorkProfile(user.workProfile).riderCode ?? user.employeeCode) : null;
  if (user.riderProfile && user.riderProfile.rider.riderCode !== code) await db.riderProfile.update({ where: { userId }, data: { userId: null } });
  if (!code) return;
  const rider = await db.deliveryRider.findFirst({ where: { restaurantId, riderCode: code }, select: { id: true } });
  if (!rider) return;
  await db.riderProfile.updateMany({ where: { riderId: rider.id, NOT: { userId } }, data: { userId } });
  await db.riderProfile.updateMany({ where: { riderId: rider.id, userId: null }, data: { userId } });
  await db.deliveryRider.update({ where: { id: rider.id }, data: { name: user.name, ...(user.phone ? { phone: user.phone } : {}) } });
}
