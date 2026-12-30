import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  DEFAULT_AUTOMATIONS,
  DEFAULT_SEGMENTS,
  type AutomationRule,
  type SegmentRule,
} from "@/lib/loyalty/automation";

interface CampaignRecord {
  id: string;
  name: string;
  channel: "EMAIL" | "WHATSAPP" | "IN_APP";
  segmentId: string;
  couponCode?: string;
  message: string;
  status: "DRAFT" | "SCHEDULED" | "PAUSED" | "COMPLETED";
  scheduledFor?: string | null;
  createdAt: string;
}

interface TemplateRecord {
  id: string;
  name: string;
  channel: "EMAIL" | "WHATSAPP" | "IN_APP";
  language: "en" | "roman" | "ur";
  body: string;
}

interface StoredMarketingData {
  campaigns: CampaignRecord[];
  automations: AutomationRule[];
  segments: SegmentRule[];
  templates: TemplateRecord[];
}

function readMarketingData(alertThresholds: unknown): StoredMarketingData {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.marketingAutomation && typeof root.marketingAutomation === "object" && !Array.isArray(root.marketingAutomation)
      ? (root.marketingAutomation as Partial<StoredMarketingData>)
      : {};
  return {
    campaigns: Array.isArray(raw.campaigns) ? raw.campaigns : [],
    automations: Array.isArray(raw.automations) && raw.automations.length > 0 ? raw.automations : DEFAULT_AUTOMATIONS,
    segments: Array.isArray(raw.segments) && raw.segments.length > 0 ? raw.segments : DEFAULT_SEGMENTS,
    templates: Array.isArray(raw.templates) ? raw.templates : [],
  };
}

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("customers.view");
    const [restaurant, customerCount, returningCount] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { name: true, alertThresholds: true },
      }),
      prisma.customer.count({ where: { restaurantId: session.restaurantId } }),
      prisma.customer.count({ where: { restaurantId: session.restaurantId, totalVisits: { gte: 2 } } }),
    ]);

    const data = readMarketingData(restaurant?.alertThresholds);

    return NextResponse.json({
      restaurantName: restaurant?.name ?? "Restaurant",
      ...data,
      audienceSummary: {
        totalCustomers: customerCount,
        returningCustomers: returningCount,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchSchema = z.object({
  campaigns: z.array(z.any()).optional(),
  automations: z.array(z.any()).optional(),
  segments: z.array(z.any()).optional(),
  templates: z.array(z.any()).optional(),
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
    const current = readMarketingData(root);

    const next: StoredMarketingData = {
      campaigns: (body.campaigns as CampaignRecord[] | undefined) ?? current.campaigns,
      automations: (body.automations as AutomationRule[] | undefined) ?? current.automations,
      segments: (body.segments as SegmentRule[] | undefined) ?? current.segments,
      templates: (body.templates as TemplateRecord[] | undefined) ?? current.templates,
    };

    root.marketingAutomation = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    return NextResponse.json({ saved: true, ...next });
  } catch (error) {
    return handleApiError(error);
  }
}
