import { after, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { guestReviewSchema } from "@/lib/validations/guest";
import { screenReviewSafely } from "@/services/cx/review-complaint.service";
import { submitGuestReview } from "@/services/guest.service";

export const POST = route<{ slug: string; token: string }>(async (request, { slug, token }) => {
  await assertSharedLimit(`review:${token}:${clientIp(request.headers)}`, 5, 10 * 60_000);
  const result = await submitGuestReview(slug, token, guestReviewSchema.parse(await request.json()), requestCookies(request));
  // The guest gets their answer first; the check runs afterwards and is retried if interrupted.
  after(() => screenReviewSafely(result.review.id));
  return NextResponse.json(result, { status: result.updated ? 200 : 201 });
});
