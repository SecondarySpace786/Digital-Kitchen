import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import { route } from "@/lib/route";
import { jobStatus } from "@/services/campaigns/scheduler.service";
import { programInput, saveProgram } from "@/services/loyalty/catalog.service";
import { ensureOpen, readProgram, reconcile } from "@/services/loyalty/ledger.service";
import { requireLoyalty } from "@/services/loyalty/ready";

/** The rules, the last scheduled runs, and whether every balance matches its history. */
export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("loyalty.manage", "settings.manage");
  await requireLoyalty();
  await ensureOpen(restaurantId);
  const [settings, jobs, check] = await Promise.all([readProgram(prisma, restaurantId), jobStatus(restaurantId), reconcile(restaurantId)]);
  return { settings, jobs: jobs.map(({ name, lastRunAt, lastStatus, runs, failures }) => ({ name, lastRunAt, lastStatus, runs, failures })), check };
});

export const PUT = route(async (request) => {
  const staff = await requireApiPermission("loyalty.manage");
  await requireLoyalty();
  await saveProgram(staff, programInput.parse(await request.json()));
});
