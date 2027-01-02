import type { PaymentMethod, StockMovementType } from "@prisma/client";
import { ACCOUNT, METHOD_ACCOUNT, payableFor } from "./accounts";
import { fromMinor, toMinor } from "./money";

export interface Line {
  account: string;
  debit: number;
  credit: number;
}

export interface Posting {
  sourceKey: string;
  sourceType: string;
  sourceId: string;
  date: Date;
  description: string;
  lines: Line[];
}

/** Positive amounts are debits, negative are credits. Empty sides are dropped. */
export function lines(...parts: [account: string, amount: number][]): Line[] {
  const result = parts
    .map(([account, amount]) => ({ account, minor: toMinor(amount) }))
    .filter((part) => part.minor !== 0)
    .map(({ account, minor }) => ({ account, debit: fromMinor(Math.max(0, minor)), credit: fromMinor(Math.max(0, -minor)) }));
  const difference = result.reduce((sum, l) => sum + toMinor(l.debit) - toMinor(l.credit), 0);
  if (difference !== 0) throw new Error(`Unbalanced entry by ${fromMinor(difference)}`);
  return result;
}

const posting = (sourceType: string, sourceId: string, date: Date, description: string, entryLines: Line[]): Posting => ({
  sourceKey: `${sourceType}:${sourceId}`, sourceType, sourceId, date, description, lines: entryLines,
});

type Amount = unknown;

export interface SaleSource {
  id: string; orderNumber: string; date: Date;
  totalAmount: Amount; taxAmount: Amount; serviceCharge: Amount; deliveryFee: Amount; discountAmount: Amount;
}

/** Revenue is recognised when the food is served, however and whenever it is paid. */
export function sale(order: SaleSource): Posting {
  const [total, tax, service, delivery, discount] = [order.totalAmount, order.taxAmount, order.serviceCharge, order.deliveryFee, order.discountAmount].map(toMinor);
  const food = total + discount - tax - service - delivery;
  return posting("ORDER", order.id, order.date, `Sale ${order.orderNumber}`, lines(
    [ACCOUNT.receivable, fromMinor(total)],
    [ACCOUNT.discounts, fromMinor(discount)],
    [ACCOUNT.foodSales, -fromMinor(food)],
    [ACCOUNT.tax, -fromMinor(tax)],
    [ACCOUNT.serviceIncome, -fromMinor(service)],
    [ACCOUNT.deliveryIncome, -fromMinor(delivery)],
  ));
}

export interface PaymentSource {
  id: string; orderNumber: string; date: Date; method: PaymentMethod;
  amount: Amount; tipAmount: Amount;
  /** Set when a rider holds the money until they hand it in. */
  withRider?: boolean;
}

/** Money collected. Tips are held for staff and are never income. */
export function receipt(payment: PaymentSource): Posting {
  const amount = toMinor(payment.amount);
  const tip = toMinor(payment.tipAmount);
  return posting("PAYMENT", payment.id, payment.date, `Payment for ${payment.orderNumber}`, lines(
    [payment.withRider ? ACCOUNT.riderCash : METHOD_ACCOUNT[payment.method], fromMinor(amount + tip)],
    [ACCOUNT.receivable, -fromMinor(amount)],
    [ACCOUNT.tips, -fromMinor(tip)],
  ));
}

export interface RefundSource extends PaymentSource {
  orderTotal: Amount;
  orderTax: Amount;
  /** False when the food was never served, so there is no sale to take back. */
  sold?: boolean;
}

/** A refund returns money and reverses the matching share of sales and tax. Money paid in advance is simply given back. */
export function refund(payment: RefundSource): Posting {
  const amount = toMinor(payment.amount);
  const tip = toMinor(payment.tipAmount);
  if (payment.sold === false) {
    return posting("REFUND", payment.id, payment.date, `Refund for ${payment.orderNumber}`, lines(
      [ACCOUNT.receivable, fromMinor(amount)], [ACCOUNT.tips, fromMinor(tip)], [METHOD_ACCOUNT[payment.method], -fromMinor(amount + tip)],
    ));
  }
  const total = toMinor(payment.orderTotal);
  const tax = total ? Math.round((amount * toMinor(payment.orderTax)) / total) : 0;
  return posting("REFUND", payment.id, payment.date, `Refund for ${payment.orderNumber}`, lines(
    [ACCOUNT.salesReturns, fromMinor(amount - tax)],
    [ACCOUNT.tax, fromMinor(tax)],
    [ACCOUNT.tips, fromMinor(tip)],
    [METHOD_ACCOUNT[payment.method], -fromMinor(amount + tip)],
  ));
}

/** Part of a payment returned to settle a complaint. */
export const partRefund = (source: Omit<RefundSource, "tipAmount">): Posting => {
  const entry = refund({ ...source, tipAmount: 0 });
  return { ...entry, sourceType: "PAYMENT_REFUND", sourceKey: `PAYMENT_REFUND:${source.id}` };
};

/** A discount given after the sale was already in the books. */
export function lateDiscount(source: { id: string; orderNumber: string; date: Date; discount: Amount; tax: Amount; service: Amount; total: Amount }): Posting {
  return posting("RECOVERY_DISCOUNT", source.id, source.date, `Service recovery discount on ${source.orderNumber}`, lines(
    [ACCOUNT.discounts, Number(source.discount)],
    [ACCOUNT.tax, Number(source.tax)],
    [ACCOUNT.serviceIncome, Number(source.service)],
    [ACCOUNT.receivable, -Number(source.total)],
  ));
}

/** Cash a rider hands in, keeps as pay, or is found to owe. Collections are posted with their payment. */
export function riderCash(entry: { id: string; date: Date; kind: string; amount: Amount; accountCode: string | null; rider: string }): Posting | null {
  const value = Number(entry.amount);
  const other = { SUBMITTED: entry.accountCode ?? ACCOUNT.drawer, KEPT: ACCOUNT.riderPayable, OPENING: ACCOUNT.openingEquity, ADJUSTMENT: ACCOUNT.cashShortage }[entry.kind];
  if (!other || !value) return null;
  const text = { SUBMITTED: "Cash handed in by", KEPT: "Earnings kept from cash by", OPENING: "Opening cash with", ADJUSTMENT: "Cash correction for" }[entry.kind];
  return posting("RIDER_CASH", entry.id, entry.date, `${text} ${entry.rider}`, lines([ACCOUNT.riderCash, value], [other, -value]));
}

/** Earnings are a cost once the work is done. Tips are the customer's money, already held for staff. */
export function riderEarning(entry: { id: string; date: Date; kind: string; amount: Amount; rider: string }): Posting {
  const value = entry.kind === "DEDUCTION" ? -Number(entry.amount) : Number(entry.amount);
  const account = entry.kind === "TIP" ? ACCOUNT.tips : entry.kind === "BONUS" ? ACCOUNT.bonuses : ACCOUNT.deliveryCosts;
  return posting("RIDER_EARNING", entry.id, entry.date, `Rider ${entry.kind.toLowerCase()}: ${entry.rider}`, lines([account, value], [ACCOUNT.riderPayable, -value]));
}

export const riderPayout = (s: { id: string; date: Date; paid: Amount; accountCode: string; number: string; rider: string }): Posting =>
  posting("RIDER_PAYOUT", s.id, s.date, `Paid ${s.rider}, settlement ${s.number}`, lines([ACCOUNT.riderPayable, Number(s.paid)], [s.accountCode, -Number(s.paid)]));

const STOCK_COUNTERPART: Partial<Record<StockMovementType, string>> = {
  OPENING: ACCOUNT.openingEquity,
  PURCHASE: ACCOUNT.payable,
  PURCHASE_RETURN: ACCOUNT.payable,
  CONSUMPTION: ACCOUNT.ingredients,
  WASTAGE: ACCOUNT.wastage,
  STOCK_IN: ACCOUNT.stockAdjustments,
  STOCK_OUT: ACCOUNT.stockAdjustments,
  CORRECTION: ACCOUNT.stockAdjustments,
  PREPARATION: ACCOUNT.stockAdjustments,
};

export const stockAccount = (type: string) => STOCK_COUNTERPART[type as StockMovementType]!;

/** The food was served, the money went back and then the order was cancelled: the refund must not lower sales a second time. */
export const cancelledRefund = (entry: { id: string; date: Date; returns: Amount; tax: Amount }): Posting =>
  posting("REFUND_CANCELLED", entry.id, entry.date, "Refund of a cancelled order is not a sales return",
    lines([ACCOUNT.receivable, fromMinor(toMinor(entry.returns) + toMinor(entry.tax))], [ACCOUNT.salesReturns, -Number(entry.returns)], [ACCOUNT.tax, -Number(entry.tax)]));

/** Reservations and transfers move no value, so they are not posted. */
export const POSTABLE_MOVEMENTS = Object.keys(STOCK_COUNTERPART) as StockMovementType[];

export interface MovementSource {
  id: string; date: Date; type: StockMovementType; quantity: Amount; cost: Amount; ingredient: string;
}

/** Buying adds to inventory; only using or losing stock is a cost. */
export function stockMovement(movement: MovementSource): Posting | null {
  const counterpart = STOCK_COUNTERPART[movement.type];
  const value = Math.sign(Number(movement.quantity)) * Number(movement.cost);
  if (!counterpart || !value) return null;
  return posting("STOCK", movement.id, movement.date, `${movement.type.replaceAll("_", " ").toLowerCase()}: ${movement.ingredient}`,
    lines([ACCOUNT.inventory, value], [counterpart, -value]));
}

const SUPPLIER_METHODS: [RegExp, string][] = [
  [/bank|cheque|transfer/i, ACCOUNT.bank], [/jazz/i, ACCOUNT.jazzcash], [/easy/i, ACCOUNT.easypaisa], [/card/i, ACCOUNT.cardClearing],
];

export function supplierPayment(payment: { id: string; date: Date; amount: Amount; method: string | null; supplier: string }): Posting {
  const account = SUPPLIER_METHODS.find(([pattern]) => pattern.test(payment.method ?? ""))?.[1] ?? ACCOUNT.cash;
  return posting("SUPPLIER_PAYMENT", payment.id, payment.date, `Paid ${payment.supplier}`,
    lines([ACCOUNT.payable, Number(payment.amount)], [account, -Number(payment.amount)]));
}

export function supplierOpening(supplier: { id: string; date: Date; openingBalance: Amount; name: string }): Posting {
  return posting("SUPPLIER_OPENING", supplier.id, supplier.date, `Opening balance owed to ${supplier.name}`,
    lines([ACCOUNT.openingEquity, Number(supplier.openingBalance)], [ACCOUNT.payable, -Number(supplier.openingBalance)]));
}

export function expenseBill(expense: { id: string; date: Date; amount: Amount; categoryCode: string; title: string }): Posting {
  return posting("EXPENSE", expense.id, expense.date, expense.title,
    lines([expense.categoryCode, Number(expense.amount)], [payableFor(expense.categoryCode), -Number(expense.amount)]));
}

export function expensePayment(payment: { id: string; date: Date; amount: Amount; accountCode: string; categoryCode: string; title: string }): Posting {
  return posting("EXPENSE_PAYMENT", payment.id, payment.date, `Paid: ${payment.title}`,
    lines([payableFor(payment.categoryCode), Number(payment.amount)], [payment.accountCode, -Number(payment.amount)]));
}

export const reverse = (entryLines: Line[]): Line[] => entryLines.map((l) => ({ account: l.account, debit: l.credit, credit: l.debit }));

export interface BranchValueSource { id: string; kind: string; date: Date; value: Amount; refNumber: string; accountCode: string | null }

/** Stock or money moving between branches of one organization. It is never a sale or a purchase. */
/** The same entry from before the books of this branch were opened. Stock and money are part of the opening balances already, so only what the branches owe each other is added. */
export function branchOpening(entry: BranchValueSource): Posting | null {
  const normal = branchValue(entry);
  return normal && { ...normal, description: `Before the books were opened. ${normal.description}`, lines: normal.lines.map((l) => (l.account === ACCOUNT.interbranch ? l : { ...l, account: ACCOUNT.openingEquity })) };
}

export function branchValue(entry: BranchValueSource): Posting | null {
  const value = fromMinor(toMinor(entry.value));
  const money = entry.accountCode ?? ACCOUNT.bank;
  const sides: Record<string, [text: string, debit: string, credit: string]> = {
    STOCK_OUT: ["Stock sent to another branch", ACCOUNT.interbranch, ACCOUNT.inventory],
    STOCK_IN: ["Stock from another branch", ACCOUNT.inventory, ACCOUNT.interbranch],
    STOCK_LOSS: ["Stock lost between branches", ACCOUNT.wastage, ACCOUNT.interbranch],
    MONEY_OUT: ["Money sent to another branch", ACCOUNT.interbranch, money],
    MONEY_IN: ["Money from another branch", money, ACCOUNT.interbranch],
    MONEY_LOSS: ["Money lost between branches", ACCOUNT.cashShortage, ACCOUNT.interbranch],
  };
  const side = sides[entry.kind];
  return side && value ? posting("BRANCH", entry.id, entry.date, `${side[0]}: ${entry.refNumber}`, lines([side[1], value], [side[2], -value])) : null;
}
