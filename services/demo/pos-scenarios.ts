import "server-only";
import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { posTotals } from "@/lib/pos/totals";
import { prisma } from "@/lib/prisma";
import { NO_REWARDS, type PosDraft } from "@/lib/validations/pos";
import { saveHold } from "@/services/pos/hold.service";
import { refundPayment, submitSale } from "@/services/pos/sale.service";
import type { DemoEnv } from "./events";
import type { Scenario } from "./scenarios";

const POS = "/dashboard/pos";

/** A takeaway cart of two dishes that need no choices. */
async function cart(env: DemoEnv): Promise<{ draft: PosDraft; total: number }> {
  const dishes = await prisma.menuItem.findMany({
    where: { restaurantId: env.restaurantId, isAvailable: true, variants: { none: {} }, modifiers: { none: {} } },
    take: 2,
  });
  if (!dishes.length) throw new AppError("Generate demo menu data first.", 409);
  const { taxRate } = await prisma.restaurant.findUniqueOrThrow({ where: { id: env.restaurantId }, select: { taxRate: true } });
  const lines = dishes.map((dish) => ({ unitPrice: Number(dish.basePrice), quantity: 2 }));
  return {
    total: posTotals({ lines, taxRate: Number(taxRate), serviceRate: 0 }).total,
    draft: {
      orderType: "TAKEAWAY", guestName: "Counter guest (demo)", guestEmail: "", deliveryPhone: "", deliveryAddress: "",
      ...NO_REWARDS, notes: "", items: dishes.map((d) => ({ menuItemId: d.id, modifierIds: [], quantity: 2 })),
    },
  };
}

async function mixedSale(env: DemoEnv) {
  const { draft, total } = await cart(env);
  const cash = Math.floor(total / 2);
  return submitSale(env.viewer, {
    action: "submit", requestId: randomUUID(), draft, orderIds: [], handOver: false, tip: 0, cashReceived: 0,
    tenders: [{ method: "CASH", amount: cash }, { method: "CARD", amount: Number((total - cash).toFixed(2)) }],
  });
}

export const POS_SCENARIOS: Scenario[] = [
  {
    id: "pos-hold", label: "Counter order on hold", expect: "A held cart waits at the till.", href: POS,
    run: async (env) => {
      const { draft, total } = await cart(env);
      await saveHold(env.viewer, { reference: "Scenario hold (demo)", total, draft });
    },
  },
  { id: "pos-mixed", label: "Counter sale, cash and card", expect: "A paid takeaway ticket reaches the kitchen.", href: POS, run: mixedSale },
  {
    id: "pos-refund", label: "Counter refund", expect: "A card payment is returned.", href: POS,
    run: async (env) => {
      const { orderIds } = await mixedSale(env);
      const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: { in: orderIds }, method: "CARD" } });
      await refundPayment(env.viewer, payment.id, "Demo: wrong dish");
    },
  },
];
