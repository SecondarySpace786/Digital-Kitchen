import { assertCron, cronReply } from "@/lib/cron";
import { route } from "@/lib/route";
import { runAllLoyaltyJobs } from "@/services/campaigns/scheduler.service";

export const maxDuration = 300;

/** Expires points and rewards, gives birthday gifts and sends due campaigns. Safe to call as often as the hosting plan allows. */
export const GET = route(async (request) => {
  assertCron(request.headers);
  return cronReply(await runAllLoyaltyJobs());
});
