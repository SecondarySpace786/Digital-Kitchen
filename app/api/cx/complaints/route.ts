import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import type { ComplaintStatus } from "@/lib/cx/settings";

const COMPLAINT_PREFIX = "[COMPLAINT:";

function parseComplaintMessage(raw: string | null) {
  if (!raw || !raw.startsWith(COMPLAINT_PREFIX)) return null;
  const endIdx = raw.indexOf("]");
  if (endIdx === -1) return null;
  const header = raw.slice(COMPLAINT_PREFIX.length, endIdx);
  const [reference = "", category = "Other", status = "SUBMITTED"] = header.split("|");
  const rest = raw.slice(endIdx + 1).trim();
  const noteMarker = "\nRESOLUTION:";
  const noteIdx = rest.indexOf(noteMarker);
  const description = noteIdx === -1 ? rest : rest.slice(0, noteIdx).trim();
  const resolutionNote = noteIdx === -1 ? "" : rest.slice(noteIdx + noteMarker.length).trim();

  return {
    reference,
    category,
    status: status as ComplaintStatus,
    description,
    resolutionNote,
  };
}

const updateComplaintSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["SUBMITTED", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
  resolutionNote: z.string().trim().max(500).optional(),
});

export async function GET() {
  try {
    const session = await requireApiPermission("customers.view");
    const rows = await prisma.serviceRequest.findMany({
      where: {
        restaurantId: session.restaurantId,
        type: "OTHER",
        message: { startsWith: COMPLAINT_PREFIX },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        table: { select: { number: true, zone: true } },
        handledBy: { select: { name: true } },
      },
    });

    const complaints = rows
      .map((row) => {
        const parsed = parseComplaintMessage(row.message);
        if (!parsed) return null;
        return {
          id: row.id,
          tableNumber: row.table.number,
          zone: row.table.zone,
          reference: parsed.reference,
          category: parsed.category,
          status: parsed.status,
          description: parsed.description,
          resolutionNote: parsed.resolutionNote,
          handledByName: row.handledBy?.name ?? null,
          createdAt: row.createdAt.toISOString(),
          resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json({ complaints });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("customers.view");
    const body = updateComplaintSchema.parse(await request.json());

    const existing = await prisma.serviceRequest.findFirst({
      where: {
        id: body.id,
        restaurantId: session.restaurantId,
        type: "OTHER",
        message: { startsWith: COMPLAINT_PREFIX },
      },
    });
    if (!existing) throw new NotFoundError("Complaint not found.");

    const parsed = parseComplaintMessage(existing.message);
    if (!parsed) throw new NotFoundError("Complaint payload is invalid.");

    const resolution = (body.resolutionNote ?? parsed.resolutionNote).trim();
    const message = `${COMPLAINT_PREFIX}${parsed.reference}|${parsed.category}|${body.status}] ${parsed.description}${
      resolution ? `\nRESOLUTION:${resolution}` : ""
    }`;

    const isDone = body.status === "RESOLVED" || body.status === "CLOSED";
    const serviceStatus = isDone
      ? "RESOLVED"
      : body.status === "ACKNOWLEDGED" || body.status === "IN_PROGRESS"
        ? "ACKNOWLEDGED"
        : "OPEN";

    const updated = await prisma.serviceRequest.update({
      where: { id: existing.id },
      data: {
        message,
        status: serviceStatus,
        handledById: session.userId,
        resolvedAt: isDone ? existing.resolvedAt ?? new Date() : null,
      },
    });

    return NextResponse.json({
      complaint: {
        id: updated.id,
        status: body.status,
        resolutionNote: resolution,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
