import { z } from "zod";
import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { setStops } from "@/services/delivery/dispatch.service";
import { settlementPdf } from "@/services/delivery/documents.service";
import { stopSharing } from "@/services/delivery/location.service";
import { requireDelivery } from "@/services/delivery/ready";
import { requireRider } from "@/services/delivery/rider-identity.service";
import { chooseStatus, RIDER_CHOICES } from "@/services/delivery/rider-status.service";
import { riderHistory, riderHome, riderMoney, riderNotices, riderProfileView } from "@/services/delivery/rider-work.service";
import { disputeByRider } from "@/services/delivery/settlement.service";

async function me() {
  const viewer = await requireApiPermission("delivery.rider_only");
  await requireDelivery();
  return requireRider(viewer);
}

const viewInput = z.object({ view: z.enum(["home", "history", "money", "profile", "notices", "receipt"]).default("home"), page: z.coerce.number().int().min(1).default(1), id: z.string().max(64).default("") });

export const GET = route(async (request) => {
  const rider = await me();
  const { view, page, id } = viewInput.parse(query(request));
  switch (view) {
    case "history": return riderHistory(rider, page);
    case "money": return riderMoney(rider);
    case "profile": return riderProfileView(rider);
    case "notices": return riderNotices(rider);
    case "receipt": return settlementPdf(rider.restaurantId, id, rider.id);
    default: return riderHome(rider);
  }
});

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), status: z.enum(RIDER_CHOICES) }),
  z.object({ action: z.literal("stops"), stops: z.array(z.string().max(64)).min(1).max(50) }),
  z.object({ action: z.literal("stopSharing") }),
  z.object({ action: z.literal("dispute"), id: z.string().max(64), reason: z.string().trim().min(3, "Please describe the problem.").max(300) }),
]);

export const POST = route(async (request) => {
  const rider = await me();
  const body = input.parse(await request.json());
  switch (body.action) {
    case "status": return chooseStatus(rider.restaurantId, rider.id, body.status);
    case "stops": return setStops(rider.restaurantId, rider.id, body.stops);
    case "stopSharing": return stopSharing(rider.id);
    case "dispute": return disputeByRider(rider.restaurantId, rider, body.id, body.reason);
  }
});
