/** Lockout rules that make a six-digit PIN impractical to guess. */
export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export const isLocked = (lockedUntil: Date | null, now = new Date()) =>
  !!lockedUntil && lockedUntil > now;

export function afterFailedAttempt(failedCount: number, now = new Date()) {
  const attempts = failedCount + 1;
  if (attempts < MAX_ATTEMPTS) return { failedLoginCount: attempts, lockedUntil: null };
  return { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) };
}
