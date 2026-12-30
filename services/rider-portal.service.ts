import "server-only";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { canMoveDelivery } from "@/lib/settlement";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { recordBalancePayment } from "@/services/payment-ledger.service";
import { DeliveryStatus, OrderStatus } from "@prisma/client";
import { z } from "zod";
import { AppError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export async function getRiderPortalData(riderCode: string) {
  const code = riderCode.trim();
  const rider = await prisma.deliveryRider.findFirst({
    where: {
      riderCode: { equals: code, mode: "insensitive" },
      isActive: true,
    },
    include: {
      restaurant: {
        select: {
          id: true,
          name: true,
          slug: true,
          phone: true,
          currency: true,
        },
      },
      deliveries: {
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          order: {
            select: {
              orderNumber: true,
              items: {
                select: {
                  id: true,
                  nameSnapshot: true,
                  quantity: true,
                },
              },
            },
          },
          messages: {
            orderBy: { createdAt: "asc" },
            take: 60,
          },
        },
      },
    },
  });

  if (!rider) {
    throw new NotFoundError("Rider portal not found or inactive.");
  }

  return {
    restaurant: rider.restaurant,
    rider: {
      id: rider.id,
      riderCode: rider.riderCode,
      name: rider.name,
      phone: rider.phone,
      vehicleType: rider.vehicleType,
      vehicleReg: rider.vehicleReg,
      availability: rider.availability,
    },
    deliveries: rider.deliveries.map((d) => ({
      id: d.id,
      deliveryCode: d.deliveryCode,
      orderNumber: d.order.orderNumber,
      customerName: d.customerName,
      customerPhone: d.customerPhone,
      deliveryAddress: d.deliveryAddress,
      orderAmount: Number(d.orderAmount),
      deliveryFee: Number(d.deliveryFee),
      paymentMethod: d.paymentMethod,
      paymentStatus: d.paymentStatus,
      status: d.status,
      estimatedMinutes: d.estimatedMinutes,
      createdAt: d.createdAt.toISOString(),
      items: d.order.items,
      messages: d.messages.map((m) => ({
        id: m.id,
        senderType: m.senderType,
        senderName: m.senderName,
        message: m.message,
        createdAt: m.createdAt.toISOString(),
      })),
    })),
  };
}

export const riderStatusUpdateSchema = z.object({
  deliveryId: z.string().min(1),
  status: z.enum(["PICKED_UP", "ON_THE_WAY", "DELIVERED", "FAILED"]),
  podRecipient: z.string().trim().max(120).optional(),
  podNote: z.string().trim().max(300).optional(),
});

export async function updateDeliveryStatusByRider(
  riderCode: string,
  input: z.infer<typeof riderStatusUpdateSchema>
) {
  const rider = await prisma.deliveryRider.findFirst({
    where: {
      riderCode: { equals: riderCode.trim(), mode: "insensitive" },
      isActive: true,
    },
    select: { id: true, restaurantId: true, name: true },
  });
  if (!rider) {
    throw new NotFoundError("Rider not found.");
  }

  const delivery = await prisma.delivery.findFirst({
    where: {
      id: input.deliveryId,
      riderId: rider.id,
      restaurantId: rider.restaurantId,
    },
  });
  if (!delivery) {
    throw new AppError("Delivery is not assigned to this rider.", 403);
  }

  if (!canMoveDelivery(delivery.status, input.status)) {
    throw new AppError("This delivery is already finished.", 409);
  }

  const now = new Date();
  const podSummary =
    input.status === "DELIVERED" && (input.podRecipient || input.podNote)
      ? `[POD] Received by ${input.podRecipient || "Customer"}${
          input.podNote ? ` — ${input.podNote}` : ""
        }`
      : null;

  await prisma.$transaction(async (tx) => {
    await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        status: input.status as DeliveryStatus,
        ...(input.status === "DELIVERED" ? { actualDeliveryAt: now } : {}),
        ...(podSummary
          ? {
              notes: delivery.notes
                ? `${delivery.notes}\n${podSummary}`
                : podSummary,
            }
          : {}),
      },
    });

    await tx.deliveryStatusHistory.create({
      data: {
        deliveryId: delivery.id,
        status: input.status as DeliveryStatus,
        note: podSummary
          ? `Updated by rider ${rider.name} · ${podSummary}`
          : `Updated by rider ${rider.name}`,
      },
    });

    if (input.status === "DELIVERED" || input.status === "FAILED") {
      const remaining = await tx.delivery.count({
        where: {
          restaurantId: rider.restaurantId,
          riderId: rider.id,
          id: { not: delivery.id },
          status: { in: ["ASSIGNED", "PICKED_UP", "ON_THE_WAY"] },
        },
      });
      if (remaining === 0) {
        await tx.deliveryRider.update({
          where: { id: rider.id },
          data: { availability: "AVAILABLE" },
        });
      }
      if (input.status === "DELIVERED") {
        if (delivery.paymentMethod === "CASH") {
          await recordBalancePayment(tx, { orderId: delivery.orderId, method: "CASH", provider: "RIDER_COD" });
          await tx.delivery.update({ where: { id: delivery.id }, data: { paymentStatus: "SUCCEEDED" } });
        }
        await tx.order.update({
          where: { id: delivery.orderId },
          data: {
            status: "COMPLETED" as OrderStatus,
            completedAt: now,
          },
        });
        await syncOrderStock(tx, delivery.orderId);
        await syncOrderLoyalty(tx, delivery.orderId);
      }
    }
  });

  return { success: true };
}

export const riderPortalChatSchema = z.object({
  deliveryId: z.string().min(1),
  message: z.string().trim().min(1).max(400),
});

export async function sendRiderPortalReply(
  riderCode: string,
  input: z.infer<typeof riderPortalChatSchema>
) {
  const rider = await prisma.deliveryRider.findFirst({
    where: {
      riderCode: { equals: riderCode.trim(), mode: "insensitive" },
      isActive: true,
    },
    select: { id: true, restaurantId: true, name: true },
  });
  if (!rider) {
    throw new NotFoundError("Rider not found.");
  }

  const delivery = await prisma.delivery.findFirst({
    where: {
      id: input.deliveryId,
      riderId: rider.id,
      restaurantId: rider.restaurantId,
    },
    select: { id: true },
  });
  if (!delivery) {
    throw new AppError("Delivery is not assigned to this rider.", 403);
  }

  const created = await prisma.deliveryMessage.create({
    data: {
      deliveryId: delivery.id,
      senderType: "RIDER",
      senderName: rider.name,
      message: input.message,
    },
  });

  return {
    id: created.id,
    senderType: created.senderType,
    senderName: created.senderName,
    message: created.message,
    createdAt: created.createdAt.toISOString(),
  };
}
