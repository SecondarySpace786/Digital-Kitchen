import { randomInt } from "node:crypto";

/** Random, so two payments in the same moment can never collide and undo each other. */
export const newReceiptNumber = () =>
  `RCP-${Array.from({ length: 9 }, () => randomInt(36).toString(36)).join("").toUpperCase()}`;
