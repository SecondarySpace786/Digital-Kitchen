export type AuthMode = "pin" | "traditional";

export const PIN_DEV_USER_ID = "pin-dev-owner";
export const PIN_DEV_DEFAULT = "1234";

/**
 * PIN mode opens the workspace without an account, so it must be asked for with
 * AUTH_MODE="pin" and is never available in production.
 */
export function getAuthMode(): AuthMode {
  return process.env.AUTH_MODE?.trim().toLowerCase() === "pin" && process.env.NODE_ENV !== "production"
    ? "pin"
    : "traditional";
}

export function isPinAuthMode(): boolean {
  return getAuthMode() === "pin";
}

/**
 * Server-only helper returning the configured 4- or 6-digit development PIN.
 */
export function getConfiguredDevPin(): string {
  const configured = process.env.DEV_AUTH_PIN?.trim() ?? "";
  if (/^(\d{4}|\d{6})$/.test(configured)) {
    return configured;
  }
  return PIN_DEV_DEFAULT;
}

/**
 * Returns the configured PIN length (4 or 6) without exposing any PIN digits.
 */
export function getDevPinLength(): 4 | 6 {
  return getConfiguredDevPin().length === 6 ? 6 : 4;
}

function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let mismatch = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    mismatch |= codeA ^ codeB;
  }
  return mismatch === 0;
}

/**
 * Verifies a 4- or 6-digit PIN against DEV_AUTH_PIN without touching the database.
 */
export function verifyDevPin(submittedPin: string): boolean {
  const normalized = submittedPin.trim();
  if (!/^(\d{4}|\d{6})$/.test(normalized)) {
    return false;
  }
  return constantTimeEqual(normalized, getConfiguredDevPin());
}
