import { route } from "@/lib/route";
import { getRewards, quote, quoteSchema, rewardActionSchema, runRewardAction } from "@/services/loyalty/customer-rewards.service";

type Params = { slug: string };

export const GET = route<Params>((request, { slug }) => getRewards(request, slug));

export const POST = route<Params>(async (request, { slug }) => {
  await runRewardAction(request, slug, rewardActionSchema.parse(await request.json()));
  return getRewards(request, slug);
});

/** Works out the bill of a cart with its offers. Nothing is reserved. */
export const PUT = route<Params>(async (request, { slug }) => quote(request, slug, quoteSchema.parse(await request.json())));
