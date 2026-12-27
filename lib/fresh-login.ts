import { AppError } from "@/lib/errors";

const MAX_AGE_MINUTES = 30;

/** Guards sensitive actions against a device that was left signed in. */
export function assertFreshLogin(session: { authAt?: number }, now = Date.now()) {
  if (now - (session.authAt ?? 0) > MAX_AGE_MINUTES * 60_000) {
    throw new AppError("For your security, sign out and sign in again to do this.", 403, "REAUTH_REQUIRED");
  }
}
