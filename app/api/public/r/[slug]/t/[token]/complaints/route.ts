import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const createComplaintSchema = z.object({
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().min(5).max(800),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  try {
    const { slug, token } = await context.params;
    const body = createComplaintSchema.parse(await request.json());

    const table = await prisma.table.findFirst({
      where: {
        qrCodeToken: token,
        isActive: true,
        restaurant: { slug, isActive: true },
      },
      select: { id: true, restaurantId: true },
    });

    if (!table) throw new NotFoundError("Table session not found.");

    const ref = `CMP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const message = `[COMPLAINT:${ref}|${body.category}|SUBMITTED] ${body.description}`;

    const created = await prisma.serviceRequest.create({
      data: {
        restaurantId: table.restaurantId,
        tableId: table.id,
        type: "OTHER",
        status: "OPEN",
        message,
      },
      select: { id: true, createdAt: true },
    });

    return NextResponse.json(
      {
        id: created.id,
        reference: ref,
        status: "SUBMITTED",
        createdAt: created.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
