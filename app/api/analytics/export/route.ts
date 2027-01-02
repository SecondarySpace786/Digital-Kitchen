import { z } from "zod";
import { FORMATS, type Format } from "@/lib/analytics/files";
import { SCENARIO_KINDS } from "@/lib/analytics/scenarios";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { exportReport, exportScenario } from "@/services/analytics/export.service";

export const maxDuration = 60;

const input = z.object({ id: z.string().max(40).optional(), name: z.string().max(80).optional(), definition: z.unknown().optional(),
  scenario: z.object({ kind: z.enum(SCENARIO_KINDS), name: z.string().trim().min(1).max(80), input: z.unknown() }).optional(), format: z.enum(Object.keys(FORMATS) as [Format, ...Format[]]) });

/** A custom report as a file: a saved one by its id, or the one that is being built. Also a what-if calculation. */
export const POST = route(async (request) => {
  const { format, scenario, ...report } = input.parse(await request.json());
  const actor = await requireTenantApiSession(undefined, { readOnlyMayPost: true });
  return scenario ? exportScenario(actor, scenario, format) : exportReport(actor, report, format);
});
