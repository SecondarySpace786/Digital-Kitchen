import { connection, NextRequest, NextResponse } from "next/server";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { deliveryReady } from "@/services/delivery/ready";
import {
  getRiderPortalData,
  riderPortalChatSchema,
  riderStatusUpdateSchema,
  sendRiderPortalReply,
  updateDeliveryStatusByRider,
} from "@/services/rider-portal.service";

/** A link alone must not open customers' addresses, so riders sign in instead. */
async function assertOldPortal() {
  if (await deliveryReady()) throw new ForbiddenError("Please sign in with your staff account to see your deliveries.");
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ riderCode: string }> }
) {
  await connection();
  try {
    await assertOldPortal();
    const { riderCode } = await params;
    const data = await getRiderPortalData(riderCode);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ riderCode: string }> }
) {
  await connection();
  try {
    await assertOldPortal();
    const { riderCode } = await params;
    const body = await request.json();
    const parsed = riderStatusUpdateSchema.parse(body);
    const result = await updateDeliveryStatusByRider(riderCode, parsed);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ riderCode: string }> }
) {
  await connection();
  try {
    await assertOldPortal();
    const { riderCode } = await params;
    const body = await request.json();
    const parsed = riderPortalChatSchema.parse(body);
    const message = await sendRiderPortalReply(riderCode, parsed);
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
