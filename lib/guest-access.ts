import "server-only";
import { randomUUID } from "node:crypto";
import type { TableAccessMode } from "@prisma/client";
import { createToken, readToken } from "@/lib/signed-token";

const VISIT_HOURS = 12;

export const guestCookieName = (tableId: string) => `tableos_visit_${tableId}`;

export function createGuestPass(sessionId: string, tableId: string, guestKey: string = randomUUID()) {
  const maxAge = VISIT_HOURS * 3600;
  const value = createToken(`${sessionId}:${guestKey}`, Date.now() + maxAge * 1000, tableId);
  return { guestKey, value, maxAge };
}

export function readGuestPass(value: string | undefined, tableId: string) {
  const token = value ? readToken(value) : null;
  if (!token?.matches(tableId)) return null;
  const [sessionId, guestKey] = token.subject.split(":");
  return sessionId && guestKey ? { sessionId, guestKey } : null;
}

/**
 * What a scanned QR code may do right now.
 * MEMBER: joined to this visit. JOIN: may join without asking.
 * CODE: needs the table code. STAFF: waits for staff to start the visit.
 * ENDED: this browser belonged to an earlier visit. OPEN: nobody is seated yet.
 */
export type GuestAccessState = "MEMBER" | "OPEN" | "JOIN" | "CODE" | "STAFF" | "ENDED";

export function guestAccessState(input: {
  mode: TableAccessMode;
  sessionId: string | null;
  passSessionIds: string[];
}): GuestAccessState {
  const { mode, sessionId, passSessionIds } = input;
  if (sessionId && passSessionIds.includes(sessionId)) return "MEMBER";
  if (passSessionIds.length > 0) return "ENDED";
  if (!sessionId) return mode === "OPEN" ? "OPEN" : "STAFF";
  return mode === "CODE" ? "CODE" : "JOIN";
}
