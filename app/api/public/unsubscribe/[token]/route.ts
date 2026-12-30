import { route } from "@/lib/route";
import { unsubscribe } from "@/services/campaigns/consent.service";
import { requireLoyalty } from "@/services/loyalty/ready";

export const POST = route<{ token: string }>(async (_request, { token }) => {
  await requireLoyalty();
  return unsubscribe(decodeURIComponent(token));
});
