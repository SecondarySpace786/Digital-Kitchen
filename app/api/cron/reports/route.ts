import { assertCron, cronReply } from "@/lib/cron";
import { route } from "@/lib/route";
import { runAllReports } from "@/services/analytics/schedules.service";

export const maxDuration = 300;

/** Sends due reports and looks for unusual days. Safe to call as often as the hosting plan allows. */
export const GET = route(async (request) => {
  assertCron(request.headers);
  return cronReply(await runAllReports());
});
