import { z } from "zod";
import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { findDuplicates, freeDishes, orderForComplaint, searchRelated, searchReviews } from "@/services/cx/complaint-search.service";
import { requireCx } from "@/services/cx/ready";

const id = z.string().min(1).max(60);
const schema = z.discriminatedUnion("find", [
  z.object({ find: z.literal("any"), q: z.string().max(80).default("") }),
  z.object({ find: z.literal("order"), orderId: id }),
  z.object({ find: z.literal("duplicates"), orderId: id.optional(), customerId: id.optional(), category: z.string().max(80).optional() }),
  z.object({ find: z.literal("dishes") }),
  z.object({ find: z.literal("reviews"), q: z.string().max(80).default("") }),
]);

/** Lookups for the complaint form. */
export const GET = route(async (request) => {
  const viewer = await requireApiPermission("complaints.create", "complaints.manage");
  await requireCx();
  const input = schema.parse(query(request));
  switch (input.find) {
    case "any": return searchRelated(viewer, input.q);
    case "order": return orderForComplaint(viewer, input.orderId);
    case "duplicates": return findDuplicates(viewer, input);
    case "dishes": return freeDishes(viewer);
    case "reviews": return searchReviews(viewer, input.q);
  }
});
