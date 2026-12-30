import { NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { splitPaymentSchema } from "@/lib/validations/guest";
import { getSplitBill, payGuestSplit } from "@/services/cx/split.service";

type Params = { slug: string; token: string };

export const GET = route<Params>((request, { slug, token }) => getSplitBill(slug, token, requestCookies(request)));

export const POST = route<Params>(async (request, { slug, token }) => {
  assertRateLimit(`pay:${token}:${clientIp(request.headers)}`, 20, 60_000);
  const result = await payGuestSplit(slug, token, splitPaymentSchema.parse(await request.json()), requestCookies(request));
  return NextResponse.json(result, { status: 201 });
});
