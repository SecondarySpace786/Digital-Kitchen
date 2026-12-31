import { useEffect, useState } from "react";

/** Hides tickets scheduled for later and shows each one the moment it is due. */
export function useDueTickets<T extends { heldUntil?: string | null }>(tickets: T[]): T[] {
  const [now, setNow] = useState(() => Date.now());
  const next = Math.min(...tickets.flatMap((t) => (t.heldUntil && Date.parse(t.heldUntil) > now ? [Date.parse(t.heldUntil)] : [])));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(next - Date.now(), 0) + 500, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [next]);
  return tickets.filter((t) => !t.heldUntil || Date.parse(t.heldUntil) <= now);
}
