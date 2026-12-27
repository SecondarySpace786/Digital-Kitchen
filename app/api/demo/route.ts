import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  DEMO_PRESETS,
  HISTORICAL_RANGE_DAYS,
  isDemoGenerationAllowed,
  type DemoPresetKey,
  type HistoricalRangeKey,
} from "@/lib/demo/config";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  ensureDemoWorkspace,
  generateDemoData,
  getDemoWorkspaceStatus,
  resetDemoWorkspace,
} from "@/services/demo/generator.service";
import {
  DEMO_MODULE_REGISTRY,
  type DemoModuleId,
} from "@/services/demo/registry";
import {
  DEMO_SCENARIOS,
  runDemoSimulationTick,
  triggerDemoScenario,
} from "@/services/demo/simulation.service";

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }),
  z.object({ action: z.literal("reset") }),
  z.object({ action: z.literal("simulate") }),
  z.object({ action: z.literal("scenario"), scenarioId: z.string().min(1) }),
  z.object({
    action: z.literal("generate"),
    preset: z.enum(["small", "medium", "large", "custom"]).default("medium"),
    range: z.enum(["today", "7d", "30d", "90d", "180d", "365d"]).default("90d"),
    seed: z.string().max(80).default("tableos-demo"),
    modules: z.array(z.string()).optional(),
    customCounts: z
      .object({
        tables: z.number().int().min(1).max(150),
        menuItems: z.number().int().min(1).max(300),
        staff: z.number().int().min(1).max(100),
        customers: z.number().int().min(1).max(2000),
        orders: z.number().int().min(1).max(4000),
        reservations: z.number().int().min(0).max(400),
        deliveries: z.number().int().min(0).max(500),
        reviews: z.number().int().min(0).max(500),
        ingredients: z.number().int().min(0).max(200),
        suppliers: z.number().int().min(0).max(30),
        purchaseOrders: z.number().int().min(0).max(200),
      })
      .optional(),
  }),
]);

export async function GET() {
  try {
    await requireTenantApiSession(["OWNER"]);
    const allowed = isDemoGenerationAllowed();
    const status = await getDemoWorkspaceStatus();
    return NextResponse.json({
      allowed,
      status,
      presets: DEMO_PRESETS,
      modules: DEMO_MODULE_REGISTRY,
      scenarios: DEMO_SCENARIOS,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireTenantApiSession(["OWNER"]);
    if (!isDemoGenerationAllowed()) {
      throw new ForbiddenError(
        "Demo generation is disabled in production. Set DEMO_MODE_ENABLED=true to enable."
      );
    }

    const body = await request.json();
    const parsed = postSchema.parse(body);

    if (parsed.action === "create") {
      const workspace = await ensureDemoWorkspace();
      return NextResponse.json({ workspace });
    }

    if (parsed.action === "reset") {
      const result = await resetDemoWorkspace();
      return NextResponse.json({ result });
    }

    if (parsed.action === "simulate") {
      const event = await runDemoSimulationTick();
      return NextResponse.json({ event });
    }

    if (parsed.action === "scenario") {
      const result = await triggerDemoScenario(parsed.scenarioId);
      return NextResponse.json({ result });
    }

    // Generate demo data
    const preset: DemoPresetKey = parsed.preset;
    const counts =
      preset === "custom" && parsed.customCounts
        ? parsed.customCounts
        : DEMO_PRESETS[preset === "custom" ? "medium" : preset];
    const days = HISTORICAL_RANGE_DAYS[parsed.range as HistoricalRangeKey] ?? 90;
    const validModuleIds = new Set(DEMO_MODULE_REGISTRY.map((m) => m.id));
    const modules = (
      parsed.modules?.length
        ? parsed.modules.filter((m): m is DemoModuleId =>
            validModuleIds.has(m as DemoModuleId)
          )
        : DEMO_MODULE_REGISTRY.map((m) => m.id)
    );

    const summary = await generateDemoData({
      preset,
      counts,
      days,
      seed: parsed.seed || "tableos-demo",
      modules,
    });

    return NextResponse.json({ summary });
  } catch (error) {
    return handleApiError(error);
  }
}
