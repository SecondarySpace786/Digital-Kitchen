import { createToken } from "@/lib/signed-token";

export const DEMO_RETURN_COOKIE = "tableos_demo_return";
export const RETURN_HOURS = 4;

/** The password hash is part of the signature, so changing it kills the token. */
export const entryBinding = (passwordHash: string) => `demo-entry:${passwordHash}`;
export const returnBinding = (passwordHash: string, loginId: string) => `demo-return:${passwordHash}:${loginId}`;

export const createEntryToken = (user: { id: string; passwordHash: string }) =>
  createToken(user.id, Date.now() + 60_000, entryBinding(user.passwordHash));
