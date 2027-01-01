const PROBLEMS: Record<string, string> = {
  PRICE_CHANGED: "Prices changed after this sale was taken. Nothing was recorded yet.",
  ALREADY_PAID: "This bill was already paid by another payment. Check whether the guest paid twice before you decide.",
  BILL_CHANGED: "The bill is smaller now than the cash that was collected.",
  SHIFT_CLOSED: "The cash belongs to a shift that is already closed and counted. Recording it now adds it to the open drawer, not to the closed shift.",
  NO_SHIFT: "No cash drawer was open when this cash was collected.",
  DRAWER_CLOSED: "Open a cash drawer first, then try again.",
  TABLE_CHANGED: "Other guests are sitting at this table now. The order is kept apart from their bill.",
  TOO_OLD: "This sale is more than three days old, so someone must confirm it.",
  ORDER_REMOVED: "The order this cash belongs to was removed.",
  FORBIDDEN: "The person who took this sale may no longer do this.",
  VALIDATION_ERROR: "The server could not read this sale.",
};

export const explainProblem = (problem: { code: string; message: string } | null) =>
  problem ? PROBLEMS[problem.code] ?? `The server did not accept this sale: ${problem.message}` : "This sale was not recorded yet.";
