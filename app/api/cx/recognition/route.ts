import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  classifyServiceAttention,
  matchCustomer,
  normalizeEmail,
  normalizePhone,
  SERVICE_ATTENTION_META,
} from "@/lib/cx/recognition";
import {
  COMPLAINT_V1_PREFIX,
  COMPLAINT_V2_PREFIX,
  parseComplaintPayload,
} from "@/lib/cx/complaints";

const lookupSchema = z.object({
  customerId: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  isVerifiedIdentity: z.boolean().optional(),
});

/**
 * Staff-only customer recognition endpoint.
 * Never exposes internal complaint history or attention flags to public/customer clients.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireApiPermission("customers.view");
    const body = lookupSchema.parse(await request.json());

    const customers = await prisma.customer.findMany({
      where: { restaurantId: session.restaurantId },
      select: { id: true, name: true, email: true, phone: true, totalVisits: true },
      take: 1000,
    });

    const match = matchCustomer(body, customers);
    if (!match.customer || match.confidence !== "HIGH") {
      return NextResponse.json({
        match,
        attentionState: "NORMAL",
        meta: SERVICE_ATTENTION_META.NORMAL,
        complaints: [],
      });
    }

    const rawComplaints = await prisma.serviceRequest.findMany({
      where: {
        restaurantId: session.restaurantId,
        type: "OTHER",
        OR: [
          { message: { startsWith: COMPLAINT_V2_PREFIX } },
          { message: { startsWith: COMPLAINT_V1_PREFIX } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, message: true, createdAt: true },
    });

    const targetPhone = normalizePhone(match.customer.phone);
    const targetEmail = normalizeEmail(match.customer.email);

    const matchedComplaints = rawComplaints
      .map((row) => {
        const parsed = parseComplaintPayload(row.message);
        if (!parsed) return null;
        const hit =
          parsed.customerId === match.customer!.id ||
          (targetPhone && normalizePhone(parsed.customerPhone) === targetPhone) ||
          (targetEmail && normalizeEmail(parsed.customerEmail) === targetEmail);
        if (!hit) return null;
        return {
          id: row.id,
          createdAt: row.createdAt.toISOString(),
          reference: parsed.reference,
          title: parsed.title,
          category: parsed.category,
          priority: parsed.priority,
          status: parsed.status,
          followUpCompleted: parsed.followUps.some((f) => f.completed),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const attentionState = classifyServiceAttention(matchedComplaints);

    return NextResponse.json({
      match,
      attentionState,
      meta: SERVICE_ATTENTION_META[attentionState],
      complaints: matchedComplaints,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
