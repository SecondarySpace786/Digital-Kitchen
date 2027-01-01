import { NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { guestComplaintSchema } from "@/lib/validations/guest";
import { listGuestComplaints, submitGuestComplaint } from "@/services/cx/guest-complaint.service";

type Params = { slug: string; token: string };

export const GET = route<Params>((request, { slug, token }) => listGuestComplaints(slug, token, requestCookies(request)));

export const POST = route<Params>(async (request, { slug, token }) => {
  await assertSharedLimit(`complaint:${token}:${clientIp(request.headers)}`, 5, 10 * 60_000);
  const created = await submitGuestComplaint(slug, token, guestComplaintSchema.parse(await request.json()), requestCookies(request));
  return NextResponse.json(created, { status: 201 });
});
