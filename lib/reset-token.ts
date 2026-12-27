import { createToken, readToken } from "@/lib/signed-token";

export const RESET_LINK_MINUTES = 30;

// Binding to the password hash makes a link stop working once the password changes.
const bound = (passwordHash: string) => `password-reset:${passwordHash}`;

export const createResetToken = (userId: string, passwordHash: string, now = Date.now()) =>
  createToken(userId, now + RESET_LINK_MINUTES * 60_000, bound(passwordHash));

export function readResetToken(token: string) {
  const read = readToken(token);
  return read && { userId: read.subject, matches: (hash: string) => read.matches(bound(hash)) };
}
