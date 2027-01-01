import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { findOrderSchema, findOwnDelivery } from "@/services/public-delivery.service";

export const POST = route<{ slug: string }>(async (request, { slug }) => {
  await assertSharedLimit(`delivery-find:${clientIp(request.headers)}`, 10, 10 * 60_000);
  return findOwnDelivery(slug, findOrderSchema.parse(await request.json()));
});
