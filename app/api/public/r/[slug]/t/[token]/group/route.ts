import { NextResponse } from "next/server";
import { requestCookies, withGuestPass } from "@/lib/guest-cookie";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { groupActionSchema } from "@/lib/validations/guest";
import { getGroup, runGroupAction } from "@/services/cx/group.service";

type Params = { slug: string; token: string };

export const GET = route<Params>((request, { slug, token }) => getGroup(slug, token, requestCookies(request)));

export const POST = route<Params>(async (request, { slug, token }) => {
  assertRateLimit(`group:${token}:${clientIp(request.headers)}`, 120, 60_000);
  const { tableId, pass, ...rest } = await runGroupAction(slug, token, groupActionSchema.parse(await request.json()), requestCookies(request));
  const response = NextResponse.json({ ok: true, ...rest });
  return tableId && pass ? withGuestPass(response, tableId, pass) : response;
});
