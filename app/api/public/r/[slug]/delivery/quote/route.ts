import { requestCookies } from "@/lib/guest-cookie";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { cartQuoteInput, quoteCart, slotsFor } from "@/services/delivery/checkout.service";

type Params = { slug: string };

export const GET = route<Params>((_request, { slug }) => slotsFor(slug));

export const POST = route<Params>(async (request, { slug }) => {
  assertRateLimit(`delivery-quote:${clientIp(request.headers)}`, 120, 60_000);
  return quoteCart(slug, cartQuoteInput.parse(await request.json()), requestCookies(request));
});
