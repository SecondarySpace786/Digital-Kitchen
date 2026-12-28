import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SECONDS = 300;

/** Verifies the Svix signature Resend puts on webhook requests. */
export function isValidSvixSignature(params: {
  secret: string;
  id: string;
  timestamp: string;
  signatures: string;
  body: string;
  now?: number;
}): boolean {
  const { secret, id, timestamp, signatures, body, now = Date.now() } = params;
  if (!(Math.abs(now / 1000 - Number(timestamp)) <= TOLERANCE_SECONDS)) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();

  return signatures.split(" ").some((entry) => {
    const candidate = Buffer.from(entry.split(",")[1] ?? "", "base64");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  });
}
