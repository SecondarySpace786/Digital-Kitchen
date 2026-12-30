import { assertCron } from "@/lib/cron";
import { route } from "@/lib/route";
import { runAllEscalations } from "@/services/cx/escalation.service";

export const maxDuration = 120;

/** Raises overdue complaints and follow-ups. Safe to call as often as the hosting plan allows. */
export const GET = route(async (request) => {
  assertCron(request.headers);
  return runAllEscalations();
});
