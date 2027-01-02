import { assertCron, cronReply } from "@/lib/cron";
import { inBackground } from "@/lib/background";
import { route } from "@/lib/route";
import { clearOldConversations } from "@/services/ai/conversations.service";
import { clearOldRequests } from "@/services/housekeeping.service";
import { runOrganizationJobs } from "@/services/organization/due.service";
import { runAllEscalations } from "@/services/cx/escalation.service";

export const maxDuration = 120;

/** Raises overdue complaints and follow-ups, and does what head office planned. Safe to call as often as the hosting plan allows. */
export const GET = route(async (request) => {
  assertCron(request.headers);
  inBackground("HOUSEKEEPING", clearOldRequests);
  inBackground("AI_RETENTION", clearOldConversations);
  const [escalations, organizations] = await Promise.all([runAllEscalations(), runOrganizationJobs()]);
  return cronReply({ ...escalations, organizations, failed: escalations.failed + organizations.failed });
});
