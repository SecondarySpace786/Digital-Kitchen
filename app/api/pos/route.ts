import { connection, NextRequest, NextResponse } from "next/server";
import { can } from "@/lib/access";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { posActionSchema, type PosAction } from "@/lib/validations/pos";
import { requireApiPermission } from "@/lib/tenant";
import { getHistory, getPosData, getSlip, searchCustomers } from "@/services/pos/catalog.service";
import { assertCan, type PosActor } from "@/services/pos/context";
import { createCustomer } from "@/services/pos/customer.service";
import { discardHold, saveHold } from "@/services/pos/hold.service";
import { claimAtTill, getWallet, quoteCart } from "@/services/pos/rewards.service";
import { cancelOrder, refundPayment, submitSale } from "@/services/pos/sale.service";
import { savePosSettings } from "@/services/pos/settings.service";
import { updateOrderStatus } from "@/services/operations.service";

const POS_ACCESS = ["orders.create", "payments.process", "orders.approve"] as const;

const session = () => requireApiPermission(...POS_ACCESS);

export async function GET(request: NextRequest) {
  await connection();
  try {
    const actor = await session();
    const query = request.nextUrl.searchParams;
    const q = (query.get("q") ?? "").slice(0, 80);
    switch (query.get("view")) {
      case "customers":
        if (!can(actor, "customers.view", "customers.manage", "payments.process")) throw new ForbiddenError();
        return NextResponse.json(await searchCustomers(actor, q));
      case "wallet":
        if (!can(actor, "customers.view", "customers.manage", "payments.process")) throw new ForbiddenError();
        return NextResponse.json(await getWallet(actor, (query.get("customerId") ?? "").slice(0, 64)));
      case "history":
        return NextResponse.json(
          await getHistory(actor, {
            q,
            filter: query.get("filter") ?? "all",
            page: Math.max(1, Number(query.get("page")) || 1),
            today: query.get("today") === "1",
          }),
        );
      case "receipt":
        return NextResponse.json(await getSlip(actor, (query.get("orderIds") ?? "").split(",").slice(0, 50)));
      default:
        return NextResponse.json(await getPosData(actor));
    }
  } catch (error) {
    return handleApiError(error);
  }
}

async function run(actor: PosActor, input: PosAction) {
  switch (input.action) {
    case "submit":
      return submitSale(actor, input);
    case "hold":
      assertCan(actor, "orders.create");
      return saveHold(actor, input);
    case "discard_hold":
      assertCan(actor, "orders.create");
      return discardHold(actor, input.holdId);
    case "approve_order":
      assertCan(actor, "orders.approve");
      return updateOrderStatus(actor, input.orderId, "APPROVED");
    case "cancel_order":
      return cancelOrder(actor, input.orderId);
    case "refund":
      return refundPayment(actor, input.paymentId, input.reason);
    case "create_customer":
      assertCan(actor, "customers.manage", "payments.process");
      return createCustomer(actor, input);
    case "quote":
      return quoteCart(actor, input.draft);
    case "claim_reward":
      return claimAtTill(actor, input);
    case "save_settings":
      assertCan(actor, "settings.manage");
      return savePosSettings(actor, input.settings);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const actor = await session();
    const input = posActionSchema.parse(await request.json());
    return NextResponse.json((await run(actor, input)) ?? { ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
