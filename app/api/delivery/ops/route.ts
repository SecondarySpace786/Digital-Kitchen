import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  DEFAULT_DELIVERY_ZONES,
  type DeliveryZoneConfig,
} from "@/lib/delivery/pricing";
import {
  calculateRiderSettlement,
  type RiderPayConfig,
} from "@/lib/delivery/settlement";

export interface DeliveryOpsSettings {
  autoAssignEnabled: boolean;
  maxSimultaneousDeliveries: number;
  acceptanceTimeoutSeconds: number;
  staleGpsMinutes: number;
  otpRequired: boolean;
  otpExpiryMinutes: number;
  scheduledDeliveryEnabled: boolean;
  payConfig: RiderPayConfig;
  zones: DeliveryZoneConfig[];
  settlements: Array<{
    id: string;
    riderId: string;
    riderName: string;
    reference: string;
    completedDeliveries: number;
    codCollected: number;
    cashSubmitted: number;
    earnings: number;
    status: "PENDING" | "SUBMITTED" | "PARTIALLY_SETTLED" | "SETTLED";
    createdAt: string;
  }>;
}

const DEFAULT_OPS: DeliveryOpsSettings = {
  autoAssignEnabled: false,
  maxSimultaneousDeliveries: 3,
  acceptanceTimeoutSeconds: 90,
  staleGpsMinutes: 5,
  otpRequired: false,
  otpExpiryMinutes: 15,
  scheduledDeliveryEnabled: true,
  payConfig: {
    model: "FIXED_PER_DELIVERY",
    fixedPerDelivery: 100,
    perKmRate: 25,
    orderPercent: 5,
    baseSalaryShare: 0,
  },
  zones: DEFAULT_DELIVERY_ZONES,
  settlements: [],
};

function readOps(alertThresholds: unknown): DeliveryOpsSettings {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.deliveryOps && typeof root.deliveryOps === "object" && !Array.isArray(root.deliveryOps)
      ? (root.deliveryOps as Partial<DeliveryOpsSettings>)
      : {};
  return {
    ...DEFAULT_OPS,
    ...raw,
    payConfig: { ...DEFAULT_OPS.payConfig, ...(raw.payConfig ?? {}) },
    zones: Array.isArray(raw.zones) && raw.zones.length > 0 ? raw.zones : DEFAULT_DELIVERY_ZONES,
    settlements: Array.isArray(raw.settlements) ? raw.settlements : [],
  };
}

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("orders.view");
    const [restaurant, riders, deliveries] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { currency: true, alertThresholds: true },
      }),
      prisma.deliveryRider.findMany({
        where: { restaurantId: session.restaurantId },
        select: { id: true, name: true, phone: true, availability: true, vehicleType: true },
      }),
      prisma.delivery.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          status: true,
          riderId: true,
          deliveryFee: true,
          order: { select: { totalAmount: true, tipAmount: true } },
        },
      }),
    ]);

    const ops = readOps(restaurant?.alertThresholds);

    const riderSummaries = riders.map((rider) => {
      const completed = deliveries.filter((d) => d.riderId === rider.id && d.status === "DELIVERED");
      const codCollected = completed.reduce((s, d) => s + Number(d.order.totalAmount ?? 0), 0);
      const tips = completed.reduce((s, d) => s + Number(d.order.tipAmount ?? 0), 0);
      const earnings = completed.length * ops.payConfig.fixedPerDelivery;
      const submitted = ops.settlements
        .filter((st) => st.riderId === rider.id)
        .reduce((s, st) => s + st.cashSubmitted, 0);

      return {
        riderId: rider.id,
        riderName: rider.name,
        isAvailable: rider.availability === "AVAILABLE",
        vehicleType: rider.vehicleType,
        ...calculateRiderSettlement({
          completedDeliveries: completed.length,
          totalCodCollected: codCollected,
          cashAlreadySubmitted: submitted,
          totalDeliveryEarnings: earnings,
          totalTips: tips,
        }),
      };
    });

    return NextResponse.json({
      currency: restaurant?.currency ?? "PKR",
      ...ops,
      riderSummaries,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchSchema = z.object({
  autoAssignEnabled: z.boolean().optional(),
  maxSimultaneousDeliveries: z.number().int().min(1).max(10).optional(),
  acceptanceTimeoutSeconds: z.number().int().min(15).max(600).optional(),
  staleGpsMinutes: z.number().int().min(1).max(60).optional(),
  otpRequired: z.boolean().optional(),
  otpExpiryMinutes: z.number().int().min(5).max(120).optional(),
  scheduledDeliveryEnabled: z.boolean().optional(),
  payConfig: z.record(z.string(), z.unknown()).optional(),
  zones: z.array(z.any()).optional(),
  settlements: z.array(z.any()).optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = patchSchema.parse(await request.json());

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });
    const root =
      restaurant?.alertThresholds && typeof restaurant.alertThresholds === "object" && !Array.isArray(restaurant.alertThresholds)
        ? { ...(restaurant.alertThresholds as Record<string, unknown>) }
        : {};
    const current = readOps(root);

    const next: DeliveryOpsSettings = {
      ...current,
      ...body,
      payConfig: body.payConfig
        ? ({ ...current.payConfig, ...body.payConfig } as RiderPayConfig)
        : current.payConfig,
      zones: (body.zones as DeliveryZoneConfig[] | undefined) ?? current.zones,
      settlements: (body.settlements as DeliveryOpsSettings["settlements"] | undefined) ?? current.settlements,
    };

    root.deliveryOps = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    return NextResponse.json({ saved: true, ...next });
  } catch (error) {
    return handleApiError(error);
  }
}
