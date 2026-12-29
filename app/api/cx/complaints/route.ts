import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  COMPLAINT_V1_PREFIX,
  COMPLAINT_V2_PREFIX,
  DEFAULT_ESCALATION_CONFIG,
  detectRecurringDishIssues,
  evaluateEscalationLevel,
  generateComplaintReference,
  parseComplaintPayload,
  serializeComplaintPayload,
  type ComplaintV2Payload,
  type EscalationConfig,
} from "@/lib/cx/complaints";

function readEscalationConfig(alertThresholds: unknown): EscalationConfig {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.complaintRecovery &&
    typeof root.complaintRecovery === "object" &&
    !Array.isArray(root.complaintRecovery)
      ? (root.complaintRecovery as Partial<EscalationConfig>)
      : {};
  return { ...DEFAULT_ESCALATION_CONFIG, ...raw };
}

const createComplaintSchema = z.object({
  tableId: z.string().optional(),
  title: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  source: z
    .enum([
      "QR_FORM",
      "GUEST_REVIEW",
      "IN_PERSON",
      "PHONE",
      "WHATSAPP",
      "EMAIL",
      "DELIVERY",
      "POS",
      "MANAGER_OBSERVATION",
      "OTHER",
    ])
    .default("IN_PERSON"),
  customerId: z.string().nullable().optional(),
  customerName: z.string().trim().max(120).nullable().optional(),
  customerPhone: z.string().trim().max(40).nullable().optional(),
  customerEmail: z.string().trim().max(120).nullable().optional(),
  orderNumber: z.string().trim().max(40).nullable().optional(),
  dishName: z.string().trim().max(100).nullable().optional(),
  stationName: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().min(5).max(1500),
  internalNotes: z.string().trim().max(1000).optional(),
  assignedStaffName: z.string().trim().max(100).nullable().optional(),
});

const patchComplaintSchema = z.object({
  id: z.string().min(1),
  status: z
    .enum([
      "NEW",
      "ACKNOWLEDGED",
      "ASSIGNED",
      "UNDER_INVESTIGATION",
      "IN_PROGRESS",
      "AWAITING_CUSTOMER",
      "AWAITING_MANAGER_APPROVAL",
      "RESOLVED",
      "CLOSED",
      "REOPENED",
    ])
    .optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  internalNotes: z.string().max(1500).optional(),
  publicResolution: z.string().max(1000).optional(),
  assignedStaffName: z.string().max(100).nullable().optional(),
  statusNote: z.string().max(400).optional(),
  addRecovery: z
    .object({
      actionType: z.enum([
        "APOLOGY",
        "MANAGER_MEETING",
        "PRIORITY_ATTENTION",
        "COMPLIMENTARY_DRINK",
        "COMPLIMENTARY_DESSERT",
        "REPLACEMENT_DISH",
        "DISCOUNT",
        "VOUCHER",
        "PARTIAL_REFUND",
        "FULL_REFUND",
        "CUSTOM",
        "FOLLOW_UP_CALL",
      ]),
      reason: z.string().trim().min(2).max(300),
      financialValue: z.number().min(0).max(1_000_000),
      approvalStatus: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("APPROVED"),
    })
    .optional(),
  addFollowUp: z
    .object({
      dueAt: z.string().min(4),
      assignedTo: z.string().max(100).optional(),
      note: z.string().max(400).optional(),
    })
    .optional(),
  completeFollowUpId: z.string().optional(),
  followUpOutcome: z
    .enum([
      "SATISFIED",
      "PARTIALLY_SATISFIED",
      "STILL_DISSATISFIED",
      "UNABLE_TO_CONTACT",
      "FURTHER_INVESTIGATION",
      "MANAGER_INTERVENTION",
    ])
    .optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireApiPermission("customers.view");
    const daysParam = Number(request.nextUrl.searchParams.get("days") ?? 90);
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(365, daysParam) : 90;
    const since = new Date(Date.now() - days * 86_400_000);

    const [restaurant, rows, orderCount] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { alertThresholds: true },
      }),
      prisma.serviceRequest.findMany({
        where: {
          restaurantId: session.restaurantId,
          type: "OTHER",
          createdAt: { gte: since },
          OR: [
            { message: { startsWith: COMPLAINT_V2_PREFIX } },
            { message: { startsWith: COMPLAINT_V1_PREFIX } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 250,
        include: {
          table: { select: { number: true, zone: true } },
          handledBy: { select: { name: true } },
        },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          createdAt: { gte: since },
          status: { not: "CANCELLED" },
        },
      }),
    ]);

    const config = readEscalationConfig(restaurant?.alertThresholds);
    const nowMs = Date.now();

    const complaints = rows
      .map((row) => {
        const payload = parseComplaintPayload(row.message);
        if (!payload) return null;
        const escalation = evaluateEscalationLevel(
          row.createdAt.toISOString(),
          payload.status,
          payload.priority,
          config,
          nowMs
        );
        return {
          id: row.id,
          tableNumber: row.table.number,
          zone: row.table.zone,
          handledByName: row.handledBy?.name ?? payload.assignedStaffName ?? null,
          createdAt: row.createdAt.toISOString(),
          resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
          escalation,
          ...payload,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const recurringDishes = detectRecurringDishIssues(
      complaints,
      orderCount,
      config.recurringThreshold
    );

    const open = complaints.filter((c) => c.status !== "RESOLVED" && c.status !== "CLOSED");
    const critical = open.filter((c) => c.priority === "CRITICAL");
    const overdue = open.filter((c) => c.escalation === "MANAGER" || c.escalation === "OWNER");
    const resolved = complaints.filter((c) => c.status === "RESOLVED" || c.status === "CLOSED");
    const totalCompensationCost = complaints.reduce(
      (sum, c) =>
        sum +
        c.recoveries
          .filter((r) => r.approvalStatus === "APPROVED")
          .reduce((s, r) => s + r.financialValue, 0),
      0
    );

    return NextResponse.json({
      complaints,
      config,
      recurringDishes,
      kpis: {
        total: complaints.length,
        open: open.length,
        critical: critical.length,
        overdue: overdue.length,
        resolved: resolved.length,
        complaintRatePer100Orders:
          orderCount > 0 ? Math.round((complaints.length / orderCount) * 10000) / 100 : 0,
        totalCompensationCost: Math.round(totalCompensationCost * 100) / 100,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiPermission("customers.view");
    const body = createComplaintSchema.parse(await request.json());

    let tableId = body.tableId;
    if (!tableId) {
      const firstTable = await prisma.table.findFirst({
        where: { restaurantId: session.restaurantId, isActive: true },
        select: { id: true },
      });
      if (!firstTable) {
        throw new NotFoundError("No active table found to attach complaint.");
      }
      tableId = firstTable.id;
    }

    const existingCount = await prisma.serviceRequest.count({
      where: {
        restaurantId: session.restaurantId,
        type: "OTHER",
        OR: [
          { message: { startsWith: COMPLAINT_V2_PREFIX } },
          { message: { startsWith: COMPLAINT_V1_PREFIX } },
        ],
      },
    });

    const reference = generateComplaintReference(existingCount + 1);
    const payload: ComplaintV2Payload = {
      v: 2,
      reference,
      title: body.title,
      category: body.category,
      priority: body.priority,
      status: "NEW",
      source: body.source,
      customerId: body.customerId ?? null,
      customerName: body.customerName ?? null,
      customerPhone: body.customerPhone ?? null,
      customerEmail: body.customerEmail ?? null,
      orderNumber: body.orderNumber ?? null,
      dishName: body.dishName ?? null,
      stationName: body.stationName ?? null,
      description: body.description,
      internalNotes: body.internalNotes ?? "",
      publicResolution: "",
      assignedStaffName: body.assignedStaffName ?? null,
      history: [
        {
          from: "NONE",
          to: "NEW",
          by: session.name ?? "Staff",
          at: new Date().toISOString(),
          note: `Registered via ${body.source}`,
        },
      ],
      recoveries: [],
      followUps: [],
    };

    const created = await prisma.serviceRequest.create({
      data: {
        restaurantId: session.restaurantId,
        tableId,
        type: "OTHER",
        status: "OPEN",
        handledById: session.userId,
        message: serializeComplaintPayload(payload),
      },
      select: { id: true, createdAt: true },
    });

    return NextResponse.json(
      { id: created.id, reference, createdAt: created.createdAt.toISOString(), complaint: payload },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("customers.view");
    const body = patchComplaintSchema.parse(await request.json());

    const existing = await prisma.serviceRequest.findFirst({
      where: {
        id: body.id,
        restaurantId: session.restaurantId,
        type: "OTHER",
      },
    });
    if (!existing) throw new NotFoundError("Complaint not found.");

    const payload = parseComplaintPayload(existing.message);
    if (!payload) throw new NotFoundError("Complaint payload is invalid.");

    const prevStatus = payload.status;
    if (body.status && body.status !== prevStatus) {
      payload.status = body.status;
      payload.history.push({
        from: prevStatus,
        to: body.status,
        by: session.name ?? "Staff",
        at: new Date().toISOString(),
        note: body.statusNote,
      });
    }
    if (body.priority) payload.priority = body.priority;
    if (typeof body.internalNotes === "string") payload.internalNotes = body.internalNotes;
    if (typeof body.publicResolution === "string") payload.publicResolution = body.publicResolution;
    if (body.assignedStaffName !== undefined) payload.assignedStaffName = body.assignedStaffName;

    if (body.addRecovery) {
      payload.recoveries.push({
        id: `rec_${Date.now().toString(36)}`,
        actionType: body.addRecovery.actionType,
        reason: body.addRecovery.reason,
        financialValue: body.addRecovery.financialValue,
        approvalStatus: body.addRecovery.approvalStatus,
        approvedBy: body.addRecovery.approvalStatus === "APPROVED" ? (session.name ?? "Manager") : undefined,
        completed: body.addRecovery.approvalStatus === "APPROVED",
        createdAt: new Date().toISOString(),
      });
    }

    if (body.addFollowUp) {
      payload.followUps.push({
        id: `fu_${Date.now().toString(36)}`,
        dueAt: body.addFollowUp.dueAt,
        assignedTo: body.addFollowUp.assignedTo ?? session.name ?? "Manager",
        note: body.addFollowUp.note,
        completed: false,
      });
    }

    if (body.completeFollowUpId) {
      payload.followUps = payload.followUps.map((f) =>
        f.id === body.completeFollowUpId
          ? {
              ...f,
              completed: true,
              outcome: body.followUpOutcome ?? "SATISFIED",
              completedAt: new Date().toISOString(),
            }
          : f
      );
    }

    const isDone = payload.status === "RESOLVED" || payload.status === "CLOSED";
    const serviceStatus = isDone
      ? "RESOLVED"
      : payload.status === "NEW"
        ? "OPEN"
        : "ACKNOWLEDGED";

    const updated = await prisma.serviceRequest.update({
      where: { id: existing.id },
      data: {
        message: serializeComplaintPayload(payload),
        status: serviceStatus,
        handledById: session.userId,
        resolvedAt: isDone ? existing.resolvedAt ?? new Date() : null,
      },
    });

    return NextResponse.json({ id: updated.id, complaint: payload });
  } catch (error) {
    return handleApiError(error);
  }
}
