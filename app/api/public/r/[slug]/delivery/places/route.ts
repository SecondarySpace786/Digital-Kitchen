import { z } from "zod";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { query, route } from "@/lib/route";
import { findAddress } from "@/services/delivery/checkout.service";

const input = z.object({ q: z.string().trim().min(3, "Type at least three letters.").max(160).optional(), lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() })
  .refine((v) => v.q || (v.lat !== undefined && v.lng !== undefined), "Type an address first.");

export const GET = route<{ slug: string }>(async (request, { slug }) => {
  assertRateLimit(`delivery-places:${clientIp(request.headers)}`, 15, 60_000);
  return findAddress(slug, input.parse(query(request)));
});
