import { assertCron, cronReply } from "@/lib/cron";
import { route } from "@/lib/route";
import { runAllDeliveryChores } from "@/services/delivery/chores.service";

export const maxDuration = 300;

/** Releases scheduled orders, withdraws unanswered offers, finds riders and deletes old positions. Safe to call as often as the hosting plan allows. */
export const GET = route(async (request) => {
  assertCron(request.headers);
  return cronReply(await runAllDeliveryChores());
});
