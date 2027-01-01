import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { offlineActionSchema } from "@/lib/validations/offline";
import { discardOfflineSale, offlineOverview, syncOfflineSale } from "@/services/offline/offline-sale.service";

const session = () => requireApiPermission("orders.create", "payments.process", "orders.approve");

export async function GET() {
  await connection();
  try {
    return NextResponse.json(await offlineOverview(await session()));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const actor = await session();
    const input = offlineActionSchema.parse(await request.json());
    return NextResponse.json(input.action === "sync" ? await syncOfflineSale(actor, input) : await discardOfflineSale(actor, input));
  } catch (error) {
    return handleApiError(error);
  }
}
