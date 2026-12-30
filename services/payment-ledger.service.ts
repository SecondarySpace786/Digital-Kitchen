import "server-only";
import type { PaymentMethod, Prisma } from "@prisma/client";
import { balanceDue } from "@/lib/settlement";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";

/** Records money collected outside the Payments screen, such as cash on delivery, once. */
export async function recordBalancePayment(
  tx: Prisma.TransactionClient,
  input: { orderId: string; method: PaymentMethod; provider: string }
) {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${input.orderId} FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: input.orderId },
    select: {
      restaurantId: true,
      totalAmount: true,
      payments: { where: { status: "SUCCEEDED" }, select: { amount: true } },
    },
  });
  const paid = order.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const due = balanceDue(Number(order.totalAmount), paid);
  if (due === 0) return;

  await tx.payment.create({
    data: {
      restaurantId: order.restaurantId,
      orderId: input.orderId,
      amount: due,
      totalPaid: due,
      method: input.method,
      provider: input.provider,
      status: "SUCCEEDED",
    },
  });
  await syncOrderLoyalty(tx, input.orderId);
}
