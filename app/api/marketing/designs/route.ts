import type { NextRequest } from "next/server";
import { z } from "zod";
import { designSchema } from "@/lib/marketing/studio";
import { listDesigns, saveDesign } from "@/services/marketing/design.service";
import { marketingRoute } from "@/services/marketing/route";

const schema = z.object({
  id: z.string().max(40).optional(),
  name: z.string().trim().min(1).max(120),
  data: designSchema,
  imageUrl: z.string().max(8_000_000).nullable(),
});

export async function GET() {
  return marketingRoute((actor) => listDesigns(actor.restaurantId));
}

export async function POST(request: NextRequest) {
  return marketingRoute(async (actor) => saveDesign(actor, schema.parse(await request.json())));
}
