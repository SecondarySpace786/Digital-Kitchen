"use client";

import { useEffect, useState } from "react";

const two = (n: number) => String(n).padStart(2, "0");

/** Minutes and seconds since the order. Only this text is drawn again each second, not the whole kitchen screen. */
export function TicketTimer({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return <>{two(Math.floor(seconds / 60))}:{two(seconds % 60)}</>;
}
