import { randomBytes } from "node:crypto";

const LETTERS = "0123456789abcdefghijklmnopqrstuvwxyz";

/** An id in the form the database uses, for rows that refer to each other before they are saved. */
export const newId = () => `c${Array.from(randomBytes(24), (byte) => LETTERS[byte % 36]).join("")}`;
