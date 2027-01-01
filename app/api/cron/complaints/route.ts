import { assertCron, cronReply } from "@/lib/cron";
import { inBackground } from "@/lib/background";
import { route } from "@/lib/route";
import { clearOldRequests } from "@/services/housekeeping.service";
import { runAllEscalations } from "@/services/cx/escalation.service";

export const maxDuration = 120;

/** Raises overdue complaints and follow-ups. Safe to call as often as the hosting plan allows. */
export const GET = route(async (request) => {
  assertCron(request.headers);
  inBackground("HOUSEKEEPING", clearOldRequests);
  return cronReply(await runAllEscalations());
});
