import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Tokens are refused without a configured secret, never signed with a public fallback. */
function secret(): string {
  const value = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error("Set AUTH_SECRET to use invitation links and trusted devices.");
  return value;
}

const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

/** `bound` is mixed into the signature, so changing it invalidates the token. */
export function createToken(subject: string, expiresAt: number, bound: string): string {
  const body = `${subject}.${expiresAt}`;
  return `${body}.${sign(`${body}.${bound}`)}`;
}

export function readToken(token: string) {
  const [subject, expiry, signature] = token.split(".");
  const expiresAt = Number(expiry);
  if (!subject || !signature || !(expiresAt > Date.now())) return null;
  return {
    subject,
    matches(bound: string): boolean {
      const expected = Buffer.from(sign(`${subject}.${expiry}.${bound}`));
      const actual = Buffer.from(signature);
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    },
  };
}
