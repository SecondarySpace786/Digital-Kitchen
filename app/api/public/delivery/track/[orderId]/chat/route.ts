import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";

const chatMessageSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty.").max(400),
});

async function resolveDeliveryByKey(orderIdOrCode: string) {
  const key = orderIdOrCode.trim();
  const delivery = await prisma.delivery.findFirst({
    where: {
      OR: [{ orderId: key }, { id: key }],
      // The conversation is private and ends with the delivery.
      status: { in: ["ASSIGNED", "PICKED_UP", "ON_THE_WAY"] },
    },
    select: {
      id: true,
      customerName: true,
    },
  });
  if (!delivery) {
    throw new NotFoundError("This chat is closed.");
  }
  return delivery;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  await connection();
  try {
    const { orderId } = await params;
    const delivery = await resolveDeliveryByKey(orderId);
    const messages = await prisma.deliveryMessage.findMany({
      where: { deliveryId: delivery.id },
      orderBy: { createdAt: "asc" },
      take: 100,
    });
    return NextResponse.json({
      messages: messages.map((m) => ({
        id: m.id,
        senderType: m.senderType,
        senderName: m.senderName,
        message: m.message,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  await connection();
  try {
    assertRateLimit(`track-chat:${clientIp(request.headers)}`, 20, 60_000);
    const { orderId } = await params;
    const delivery = await resolveDeliveryByKey(orderId);
    const body = await request.json();
    const { message } = chatMessageSchema.parse(body);

    const created = await prisma.deliveryMessage.create({
      data: {
        deliveryId: delivery.id,
        senderType: "CUSTOMER",
        senderName: delivery.customerName,
        message,
      },
    });

    return NextResponse.json(
      {
        message: {
          id: created.id,
          senderType: created.senderType,
          senderName: created.senderName,
          message: created.message,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
