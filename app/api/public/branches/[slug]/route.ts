import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { findBranches, findInput } from "@/services/organization/routing.service";

/** A POST, so that somebody's location never ends up in an address or a log. */
export const POST = route<{ slug: string }>(async (request, { slug }) => {
  assertRateLimit(`find-branch:${clientIp(request.headers)}`, 60, 60_000);
  return findBranches(slug, findInput.parse(await request.json()));
});
