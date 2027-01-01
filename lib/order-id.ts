import "server-only";
import { createHash } from "node:crypto";

/** Where an order was made. It is the first part of the order's id, so reports can tell a till sale from a replacement dish. */
export type OrderOrigin = "pos" | "qr" | "web" | "free";

/**
 * The same request always gives the same id. The database accepts an id once, so a repeated request
 * can never make a second order, on any server.
 */
export const orderIdFor = (origin: OrderOrigin, ...request: string[]) =>
  `${origin}_${createHash("sha256").update(request.join(":")).digest("hex").slice(0, 28)}`;

/** Kept when a backup gives an order a new id. */
export const originOf = (orderId: string) => /^(pos|qr|web|free)_/.exec(orderId)?.[0] ?? "";
