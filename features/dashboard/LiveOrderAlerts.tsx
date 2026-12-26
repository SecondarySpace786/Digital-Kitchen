"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight } from "lucide-react";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { cn } from "@/lib/utils";

// `display` transitions discretely, so hidden elements fade out and then take no space.
const fade = "transition-all transition-discrete duration-300 starting:opacity-0";

function AlertPill({
  count,
  href,
  describe,
}: {
  count: number;
  href: string;
  describe: (count: number) => string;
}) {
  const [lastCount, setLastCount] = useState(count);
  if (count > 0 && count !== lastCount) setLastCount(count);
  if (lastCount === 0) return null;

  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-[13px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70",
        fade,
        count === 0 && "hidden opacity-0"
      )}
    >
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      <AnimatedCounter value={describe(lastCount)} />
      <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

const plural = (count: number) => (count === 1 ? "order" : "orders");

export function LiveOrderAlerts({
  pendingApproval,
  ready,
}: {
  pendingApproval: number;
  ready: number;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap gap-2",
        fade,
        pendingApproval + ready === 0 && "hidden opacity-0"
      )}
    >
      <AlertPill
        count={pendingApproval}
        href="/dashboard/orders?status=PENDING_APPROVAL"
        describe={(n) => `${n} ${plural(n)} waiting for approval`}
      />
      <AlertPill
        count={ready}
        href="/dashboard/orders?status=READY"
        describe={(n) => `${n} ${plural(n)} ready at the pass`}
      />
    </div>
  );
}
