import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";

const riderReplySchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty.").max(400),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER",
    ]);
    const { id } = await params;

    const delivery = await prisma.delivery.findFirst({
      where: { id, restaurantId: session.restaurantId },
      select: { id: true },
    });
    if (!delivery) {
      throw new NotFoundError("Delivery not found.");
    }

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
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER",
    ]);
    const { id } = await params;

    const delivery = await prisma.delivery.findFirst({
      where: { id, restaurantId: session.restaurantId },
      include: { rider: { select: { name: true } } },
    });
    if (!delivery) {
      throw new NotFoundError("Delivery not found.");
    }

    const body = await request.json();
    const { message } = riderReplySchema.parse(body);

    const created = await prisma.deliveryMessage.create({
      data: {
        deliveryId: delivery.id,
        senderType: "RIDER",
        senderName: delivery.rider?.name ?? session.name ?? "Delivery Rider",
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
