import "server-only";
import { Prisma, type DeliveryZone } from "@prisma/client";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { polygonProblem, pointOf, type Pair, type Point } from "@/lib/delivery/geo";
import type { QuoteRules, Zone } from "@/lib/delivery/pricing";
import { deliverySettingsSchema, describeHours, hoursSchema, parseDeliverySettings, PAYMENT_METHODS, type DeliverySettingsData, type Hours } from "@/lib/delivery/settings";
import { AppError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";

type Db = Prisma.TransactionClient;
export interface StaffActor { restaurantId: string; userId: string; name?: string | null }

const number = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

export function toZone(row: DeliveryZone): Zone & { color: string } {
  const hours = hoursSchema.safeParse(row.hours);
  return {
    id: row.id, name: row.name, kind: row.kind as Zone["kind"], color: row.color, isActive: row.isActive, priority: row.priority,
    center: pointOf(row.centerLat, row.centerLng), radiusKm: row.radiusKm, polygon: (row.polygon ?? []) as Pair[], localities: row.localities,
    minOrder: Number(row.minOrder), baseFee: Number(row.baseFee), includedKm: Number(row.includedKm), perKm: Number(row.perKm),
    minFee: number(row.minFee), maxFee: number(row.maxFee), maxKm: number(row.maxKm), freeAbove: number(row.freeAbove),
    paymentMethods: row.paymentMethods, hours: hours.success ? hours.data : null, minMinutes: row.minMinutes, maxMinutes: row.maxMinutes,
  };
}

const parseAreaFees = (value: unknown) =>
  (Array.isArray(value) ? value : []).flatMap((entry: { area?: unknown; fee?: unknown }) =>
    typeof entry?.area === "string" && entry.area.trim() && Number.isFinite(Number(entry.fee)) ? [{ area: entry.area.trim(), fee: Number(entry.fee) }] : []);

export interface DeliveryRules extends QuoteRules {
  settings: DeliverySettingsData;
  zones: ReturnType<typeof toZone>[];
  timezone: string;
  currency: string;
  fallbackMinutes: number;
}

export async function readRules(restaurantId: string, db: Db = prisma): Promise<DeliveryRules> {
  const restaurant = await db.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { currency: true, timezone: true, deliverySettings: true, deliveryConfig: true, deliveryZones: { orderBy: [{ priority: "desc" }, { name: "asc" }] } },
  });
  const { deliverySettings: base, deliveryConfig: config } = restaurant;
  const settings = parseDeliverySettings(config?.settings);
  return {
    enabled: base?.isEnabled ?? true,
    pickup: pointOf(config?.pickupLat, config?.pickupLng),
    zones: restaurant.deliveryZones.map(toZone),
    settings,
    standard: {
      baseFee: Number(base?.defaultFee ?? 0), ...settings.pricing, freeAbove: number(base?.freeDeliveryThreshold ?? null),
      minOrder: Number(base?.minOrderAmount ?? 0), methods: base?.paymentOptions ?? ["CASH", "CARD"], areaFees: parseAreaFees(base?.areaFees),
    },
    money: (value) => formatCurrency(value, restaurant.currency),
    timezone: restaurant.timezone,
    currency: restaurant.currency,
    fallbackMinutes: base?.estimatedMinutes ?? 35,
  };
}

/** Area names that have their own fee, offered while typing an address. */
export const deliveryAreas = (rules: DeliveryRules) =>
  [...new Set([...(rules.standard.areaFees ?? []).map((a) => a.area), ...rules.zones.filter((z) => z.isActive).flatMap((z) => z.localities)])].sort();

const optionalMoney = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().min(0).max(1_000_000).nullable());

export const settingsInput = z.object({
  isEnabled: z.boolean(),
  defaultFee: z.coerce.number().min(0).max(50_000),
  minOrderAmount: z.coerce.number().min(0).max(500_000),
  freeDeliveryThreshold: optionalMoney,
  estimatedMinutes: z.coerce.number().int().min(5).max(240),
  paymentOptions: z.array(z.enum(PAYMENT_METHODS)).min(1, "Choose at least one payment method."),
  pickup: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable(),
  settings: deliverySettingsSchema,
});

export async function getSettings(restaurantId: string) {
  const rules = await readRules(restaurantId);
  return {
    isEnabled: rules.enabled, defaultFee: rules.standard.baseFee, minOrderAmount: rules.standard.minOrder, freeDeliveryThreshold: rules.standard.freeAbove,
    estimatedMinutes: rules.fallbackMinutes, paymentOptions: rules.standard.methods, pickup: rules.pickup, settings: rules.settings, currency: rules.currency,
    zones: rules.zones.length, services: { routing: !!process.env.DELIVERY_ROUTING_URL?.trim(), geocoding: !!process.env.DELIVERY_GEOCODING_URL?.trim() },
  };
}

export async function saveSettings(actor: StaffActor, input: z.infer<typeof settingsInput>) {
  const { restaurantId } = actor;
  if (input.settings.routing === "ROAD" && !process.env.DELIVERY_ROUTING_URL?.trim()) {
    throw new AppError("Road distances need a routing service. Set DELIVERY_ROUTING_URL first.", 400, "ROUTING_NOT_CONFIGURED");
  }
  if (input.settings.addressSearch && !process.env.DELIVERY_GEOCODING_URL?.trim()) {
    throw new AppError("Address search needs a geocoding service. Set DELIVERY_GEOCODING_URL first.", 400, "GEOCODING_NOT_CONFIGURED");
  }
  const base = {
    isEnabled: input.isEnabled, defaultFee: input.defaultFee, minOrderAmount: input.minOrderAmount, freeDeliveryThreshold: input.freeDeliveryThreshold || null,
    estimatedMinutes: input.estimatedMinutes, paymentOptions: input.paymentOptions,
    ...(input.settings.hours ? { availableHours: describeHours(input.settings.hours) } : {}),
  };
  const config = { settings: input.settings as unknown as Prisma.InputJsonValue, pickupLat: input.pickup?.lat ?? null, pickupLng: input.pickup?.lng ?? null };
  await prisma.$transaction(async (tx) => {
    await tx.deliverySettings.upsert({ where: { restaurantId }, create: { restaurantId, ...base }, update: base });
    await tx.deliveryConfig.upsert({ where: { restaurantId }, create: { restaurantId, ...config }, update: config });
    await recordStaffActivitySafe(tx, { ...actor, action: "Updated delivery settings", entityType: "DeliverySettings" });
  });
  return getSettings(restaurantId);
}

const corner = z.tuple([z.number(), z.number()]);
const optionalPoint = z.object({ lat: z.number(), lng: z.number() }).nullable().default(null);
const optionalPositive = z.preprocess((v) => (v === "" || v === undefined || v === 0 ? null : v), z.coerce.number().positive().max(1_000_000).nullable());
const optionalMinutes = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().int().min(5).max(600).nullable());

export const zoneInput = z.object({
  id: z.string().max(64).optional(),
  name: z.string().trim().min(2, "Give the zone a name.").max(60),
  kind: z.enum(["RADIUS", "POLYGON", "AREA"]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#d97706"),
  isActive: z.boolean().default(true),
  priority: z.coerce.number().int().min(0).max(100).default(0),
  center: optionalPoint,
  radiusKm: optionalPositive,
  polygon: z.array(corner).max(100).default([]),
  localities: z.array(z.string().trim().min(2).max(80)).max(200).default([]),
  minOrder: z.coerce.number().min(0).max(500_000).default(0),
  baseFee: z.coerce.number().min(0).max(50_000),
  includedKm: z.coerce.number().min(0).max(500).default(0),
  perKm: z.coerce.number().min(0).max(10_000).default(0),
  minFee: optionalPositive,
  maxFee: optionalPositive,
  maxKm: optionalPositive,
  freeAbove: optionalPositive,
  paymentMethods: z.array(z.enum(PAYMENT_METHODS)).default([]),
  hours: hoursSchema.nullable().default(null),
  minMinutes: optionalMinutes,
  maxMinutes: optionalMinutes,
}).superRefine((zone, ctx) => {
  const wrong = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (zone.kind === "RADIUS" && (!zone.radiusKm || zone.radiusKm > 200)) wrong("radiusKm", "Enter a radius of up to 200 km.");
  if (zone.kind === "AREA" && !zone.localities.length) wrong("localities", "Add at least one area name.");
  if (zone.kind === "POLYGON") {
    const problem = polygonProblem(zone.polygon);
    if (problem) wrong("polygon", problem);
  }
  if (zone.minFee && zone.maxFee && zone.minFee > zone.maxFee) wrong("maxFee", "The largest fee is lower than the smallest.");
  if (!!zone.minMinutes !== !!zone.maxMinutes || (zone.minMinutes ?? 0) > (zone.maxMinutes ?? 0)) wrong("maxMinutes", "Enter both times, the shorter one first.");
});

export async function listZones(restaurantId: string) {
  const { zones, pickup, currency, settings } = await readRules(restaurantId);
  return { zones, pickup, currency, outsideZones: settings.outsideZones };
}

export async function saveZone(actor: StaffActor, input: z.infer<typeof zoneInput>) {
  const { restaurantId } = actor;
  const { id, center, hours, polygon, ...rest } = input;
  if (input.kind === "RADIUS" && !center && !(await readRules(restaurantId)).pickup) {
    throw new AppError("Set the restaurant's pickup location in Settings first, or place the centre of this zone.", 400, "PICKUP_NEEDED");
  }
  const data = {
    ...rest, centerLat: center?.lat ?? null, centerLng: center?.lng ?? null, polygon: input.kind === "POLYGON" ? polygon : [],
    localities: input.kind === "AREA" ? [...new Set(rest.localities)] : [], hours: (hours as Hours | null) ?? Prisma.DbNull,
  };
  if (id && !(await prisma.deliveryZone.findFirst({ where: { id, restaurantId }, select: { id: true } }))) throw new NotFoundError("Zone not found.");
  const saved = id ? await prisma.deliveryZone.update({ where: { id }, data }) : await prisma.deliveryZone.create({ data: { restaurantId, ...data } });
  await recordStaffActivitySafe(prisma, { ...actor, action: `${id ? "Changed" : "Added"} delivery zone ${saved.name}`, entityType: "DeliveryZone", entityId: saved.id });
  return toZone(saved);
}

/** Past deliveries keep the zone's name and fee, so removing a zone never changes them. */
export async function removeZone(actor: StaffActor, id: string) {
  const { count } = await prisma.deliveryZone.deleteMany({ where: { id, restaurantId: actor.restaurantId } });
  if (!count) throw new NotFoundError("Zone not found.");
  await recordStaffActivitySafe(prisma, { ...actor, action: "Removed a delivery zone", entityType: "DeliveryZone", entityId: id });
}

export type { Point };
