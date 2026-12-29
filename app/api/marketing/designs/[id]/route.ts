import type { NextRequest } from "next/server";
import { deleteDesign, getDesign } from "@/services/marketing/design.service";
import { marketingRoute } from "@/services/marketing/route";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  return marketingRoute(async (actor) => getDesign(actor.restaurantId, (await params).id));
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  return marketingRoute(async (actor) => {
    await deleteDesign(actor.restaurantId, (await params).id);
    return { deleted: true };
  });
}
