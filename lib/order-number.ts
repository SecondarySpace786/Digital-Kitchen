/**
 * New orders get a public number such as ORD-482731: six random digits, the first never zero.
 * Orders taken without a connection carry LOCAL-482731 until the server gives them a real number.
 */
export const PUBLIC_ORDER_NUMBER_RE = /^ORD-[1-9][0-9]{5}$/;
export const LOCAL_ORDER_NUMBER_RE = /^LOCAL-[1-9][0-9]{5}$/;
export const FIRST_ORDER_NUMBER = 100_000;
export const ORDER_NUMBER_SPACE = 900_000;

const UINT32 = 2 ** 32;
/** Values above this would make some numbers slightly more likely than others. */
const FAIR_LIMIT = UINT32 - (UINT32 % ORDER_NUMBER_SPACE);

/** Works on the server and in browsers. */
export function randomSixDigitNumber(): number {
  const value = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(value);
  while (value[0] >= FAIR_LIMIT);
  return FIRST_ORDER_NUMBER + (value[0] % ORDER_NUMBER_SPACE);
}

export const publicOrderNumber = (digits: number) => `ORD-${digits}`;
export const generateLocalOrderNumber = () => `LOCAL-${randomSixDigitNumber()}`;

export const isValidPublicOrderNumber = (value: string | null | undefined) => Boolean(value && PUBLIC_ORDER_NUMBER_RE.test(value.trim()));

/** Lets people type `482731`, `#ord-482731` or an older number, and finds the same order. */
export function normalizeOrderSearchQuery(raw: string): string {
  const trimmed = raw.trim().toUpperCase().replace(/^#\s*/, "");
  return /^[1-9][0-9]{5}$/.test(trimmed) ? `ORD-${trimmed}` : trimmed;
}
