import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { generateCaption, generateImage } from "@/services/marketing/ai.service";
import { marketingRoute } from "@/services/marketing/route";
import { getStatus, testConnection } from "@/services/marketing/status.service";

export const maxDuration = 300;

const schema = z.discriminatedUnion("test", [
  z.object({ test: z.literal("connection") }),
  z.object({ test: z.literal("caption"), requestId: z.string().uuid(), confirmed: z.literal(true) }),
  z.object({ test: z.literal("image"), requestId: z.string().uuid(), confirmed: z.literal(true) }),
]);

const SAMPLE_FACTS = { restaurantName: "Test Kitchen", productName: "Chicken Pizza", priceText: "PKR 600", description: "", discountBadge: "" };

export async function GET() {
  return marketingRoute((actor) => getStatus(actor.restaurantId));
}

export async function POST(request: NextRequest) {
  return marketingRoute(async (actor) => {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) throw new AppError("Confirm the test before it runs.", 400, "CONFIRMATION_REQUIRED");
    const input = parsed.data;
    if (input.test === "connection") return testConnection(actor.restaurantId);
    if (input.test === "caption") {
      return generateCaption(actor, { requestId: input.requestId, facts: SAMPLE_FACTS, language: "english" });
    }
    return generateImage(actor, {
      requestId: input.requestId,
      facts: SAMPLE_FACTS,
      mode: "advertise",
      styleId: "orange_black",
      aspectRatio: "1:1",
    });
  });
}
