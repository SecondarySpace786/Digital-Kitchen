import { requestCookies } from "@/lib/guest-cookie";
import { route } from "@/lib/route";
import { splitQuoteSchema } from "@/lib/validations/guest";
import { quoteGuestSplit } from "@/services/cx/split.service";

export const POST = route<{ slug: string; token: string }>(async (request, { slug, token }) =>
  quoteGuestSplit(slug, token, splitQuoteSchema.parse(await request.json()), requestCookies(request)),
);
