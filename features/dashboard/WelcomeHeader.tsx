import React from "react";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { greetingForHour, serviceLabelForHour } from "@/lib/service-period";
import { getZonedParts, safeTimeZone } from "@/lib/timezone";
import { LiveStatusDot } from "@/components/ui/LiveStatusDot";

interface WelcomeHeaderProps {
  restaurantName: string;
  timeZone: string;
  now: number;
  actions: React.ReactNode;
}

export function WelcomeHeader({ restaurantName, timeZone, now, actions }: WelcomeHeaderProps) {
  const status = useConnectionStatus();
  const date = new Date(now);
  const { hour } = getZonedParts(date, timeZone);
  const today = date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: safeTimeZone(timeZone),
  });

  return (
    <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs text-zinc-500" suppressHydrationWarning>
          <LiveStatusDot status={status} />
          <span suppressHydrationWarning>{today}</span>
          <span className="text-zinc-400" aria-hidden="true">/</span>
          <span suppressHydrationWarning>{serviceLabelForHour(hour)}</span>
        </p>
        <h2
          className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl"
          suppressHydrationWarning
        >
          {greetingForHour(hour)}, {restaurantName}
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Here is how service is running. Figures update as things happen.
        </p>
      </div>
      {actions}
    </section>
  );
}
