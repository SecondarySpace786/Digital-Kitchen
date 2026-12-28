/** Tax and service charge apply to the subtotal left after any discount. */
export function billTotals(subtotal: number, discount: number, taxRate: number, serviceRate: number) {
  const round = (value: number) => Number(value.toFixed(2));
  const discounted = Math.max(0, round(subtotal - discount));
  const taxAmount = round((discounted * taxRate) / 100);
  const serviceCharge = round((discounted * serviceRate) / 100);
  return { taxAmount, serviceCharge, totalAmount: round(discounted + taxAmount + serviceCharge) };
}
