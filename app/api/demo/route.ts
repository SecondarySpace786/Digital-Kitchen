import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { progressResponse } from "@/lib/backup/http";
import { ConflictError, handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { deleteDemo, generateDemo, generateNetwork, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { runScenario, SCENARIOS } from "@/services/demo/scenarios";
import { haltSimulation, resumeSimulation, runBurst, simulationSchema, startSimulation, tickSimulation } from "@/services/demo/simulation.service";
import { demoStatus } from "@/services/demo/status.service";
import { assertDemoEnabled, createWorkspace, demoScope, workspaceOf } from "@/services/demo/workspace.service";
import { DEMO_MODULES } from "@/lib/demo/registry";

export const maxDuration = 300;

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }),
  generateSchema.extend({ action: z.literal("generate") }),
  z.object({ action: z.literal("branches") }),
  z.object({ action: z.literal("reset"), confirm: z.literal("RESET") }),
  z.object({ action: z.literal("delete"), confirm: z.literal("DELETE") }),
  z.object({ action: z.literal("scenario"), id: z.string() }),
  z.object({ action: z.literal("burst"), count: z.number().int().min(1).max(100) }),
  simulationSchema.extend({ action: z.literal("start") }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("stop") }),
  z.object({ action: z.literal("tick") }),
]);

export async function GET() {
  await connection();
  try {
    const { workspace, inDemo } = await demoScope(await requireTenantApiSession(["OWNER"]));
    return NextResponse.json({
      inDemo,
      modules: DEMO_MODULES.map(({ id, label }) => ({ id, label })),
      scenarios: SCENARIOS.map(({ id, label, expect, href, group }) => ({ id, label, expect, href, group: group ?? "Restaurant" })),
      status: workspace ? await demoStatus(workspace.restaurantId) : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession();
    const body = schema.parse(await request.json());

    // Any demo screen may keep a simulation the owner started moving.
    if (body.action === "tick") {
      const own = await workspaceOf(session.restaurantId);
      if (own) {
        assertDemoEnabled();
        return NextResponse.json(await tickSimulation(own.restaurantId));
      }
    }
    const { workspace, ownerId, inDemo } = await demoScope(session);

    if (body.action === "create") {
      if (!inDemo) await createWorkspace(ownerId);
      return NextResponse.json({ success: true });
    }
    if (!workspace) throw new ConflictError("Create the demo workspace first.");
    const id = workspace.restaurantId;

    switch (body.action) {
      case "generate":
        return progressResponse((progress) => generateDemo(id, body, progress));
      case "branches":
        return progressResponse((progress) => generateNetwork(id, progress));
      case "reset":
        await resetDemo(id);
        break;
      case "delete":
        if (inDemo) throw new ConflictError("Return to your own restaurant before deleting the demo.");
        await deleteDemo(id);
        break;
      case "scenario":
        return NextResponse.json(await runScenario(id, body.id));
      case "burst":
        return NextResponse.json({ events: await runBurst(id, body.count) });
      case "start":
        await startSimulation(id, body);
        break;
      case "pause":
        await haltSimulation(id, "PAUSED");
        break;
      case "resume":
        await resumeSimulation(id);
        break;
      case "stop":
        await haltSimulation(id, "STOPPED");
        break;
      case "tick":
        return NextResponse.json(await tickSimulation(id));
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
