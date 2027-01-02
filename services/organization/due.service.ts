import "server-only";
import { inBackground } from "@/lib/background";
import { logError } from "@/lib/log";
import { openPlannedBranches } from "./branches.service";
import { checkHealth } from "./health.service";
import { runDueMenuUpdates } from "./menu.service";
import { linkAllEarlierProofs } from "./people.service";
import { organizationReady } from "./ready";
import { adoptRestaurants } from "./setup.service";
import { runDueStaffMoves } from "./staff.service";

/** Everything that was planned for a moment that has come. Each job can be repeated without harm. */
export async function runOrganizationJobs() {
  if (!(await organizationReady())) return { failed: 0 };
  const jobs = { organizations: adoptRestaurants, branches: openPlannedBranches, menu: runDueMenuUpdates, moves: runDueStaffMoves, people: linkAllEarlierProofs, health: checkHealth };
  const result: Record<string, unknown> & { failed: number } = { failed: 0 };
  for (const [name, job] of Object.entries(jobs)) {
    try { result[name] = await job(); } catch (error) { result.failed += 1; logError(`ORGANIZATION_${name.toUpperCase()}`, error); }
  }
  return result;
}

const EVERY_MS = 5 * 60_000;
let last = 0;
/** Keeps planned changes on time on hosting plans whose scheduler only runs daily. */
export function runOrganizationSoon() {
  if (Date.now() - last < EVERY_MS) return;
  last = Date.now();
  inBackground("ORGANIZATION_JOBS", runOrganizationJobs);
}
