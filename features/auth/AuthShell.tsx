import React from "react";
import Link from "next/link";
import { BrandMark, BrandWordmark } from "@/components/layout/BrandMark";
import { cn } from "@/lib/utils";

interface AuthShellProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Wider form column for multi-field flows such as registration. */
  wide?: boolean;
}

const SAMPLE_TICKETS = [
  { table: "T4", minutes: 3, items: ["2× Chicken karahi", "1× Garlic naan", "2× Mint lemonade"], state: "In the kitchen", tone: "bg-amber-400" },
  { table: "T11", minutes: 7, items: ["1× Grilled sea bass", "1× Caesar salad"], state: "Ready to serve", tone: "bg-emerald-400" },
  { table: "Delivery", minutes: 12, items: ["3× Beef burger", "3× Loaded fries"], state: "Rider on the way", tone: "bg-sky-400" },
];

const FLOOR = ["free", "seated", "seated", "reserved", "free", "seated", "reset", "seated", "free", "seated", "reserved", "free"] as const;

const FLOOR_TONE: Record<(typeof FLOOR)[number], string> = {
  free: "border-emerald-400/50 bg-emerald-400/10",
  seated: "border-orange-400/60 bg-orange-400/15",
  reserved: "border-violet-400/60 bg-violet-400/15",
  reset: "border-white/20 bg-white/5",
};

/** Illustrative service view: a ticket rail over a tiny floor plan. Decorative only. */
export function ServiceRail() {
  return (
    <div aria-hidden="true" className="relative">
      <div className="grid grid-cols-6 gap-2 opacity-90">
        {FLOOR.map((state, index) => (
          <div
            key={index}
            className={cn(
              "flex aspect-square items-center justify-center rounded-full border text-[10px] font-semibold text-white/70",
              index % 3 === 1 && "rounded-xl",
              FLOOR_TONE[state]
            )}
          >
            {index + 1}
          </div>
        ))}
      </div>

      <div className="mt-8 h-1.5 rounded-full bg-gradient-to-r from-white/25 via-white/10 to-transparent" />
      <div className="-mt-1 -mb-6 flex gap-3 overflow-hidden pb-6 [mask-image:linear-gradient(to_right,black_75%,transparent)]">
        {SAMPLE_TICKETS.map((ticket, index) => (
          <div
            key={ticket.table}
            className="w-44 shrink-0 animate-rise-in rounded-b-lg rounded-t-sm bg-[#fbfaf7] p-3 text-[#171c2a] shadow-xl"
            style={{ animationDelay: `${200 + index * 120}ms`, rotate: `${(index - 1) * 1.5}deg` }}
          >
            <div className="flex items-center justify-between border-b border-dashed border-[#c9ced8] pb-1.5 text-[11px]">
              <span className="font-semibold">{ticket.table}</span>
              <span className="font-mono text-[#687083]">{ticket.minutes}:00</span>
            </div>
            <ul className="mt-1.5 space-y-0.5 font-mono text-[10.5px] leading-snug text-[#3b4253]">
              {ticket.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] font-medium text-[#505869]">
              <span className={cn("h-1.5 w-1.5 rounded-full", ticket.tone)} />
              {ticket.state}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AuthShell({ title, description, children, wide = false }: AuthShellProps) {
  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="relative hidden w-[46%] max-w-[680px] flex-col justify-between overflow-hidden bg-[var(--sidebar)] p-10 text-white lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 -right-40 h-96 w-96 rounded-full bg-amber-400/10 blur-3xl"
        />
        <Link href="/" className="relative flex items-center gap-2.5 self-start rounded-lg">
          <BrandMark />
          <BrandWordmark className="text-white" />
        </Link>

        <div className="relative">
          <ServiceRail />
          <p className="mt-12 max-w-md font-display text-[34px] leading-[1.12] font-medium text-white">
            Every table, ticket and delivery in one calm view.
          </p>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/60">
            QR ordering, a live floor map, kitchen display, payments and riders,
            built for the pace of a real service.
          </p>
        </div>

        <p className="relative text-xs text-white/40">TableOS · Restaurant operating system</p>
      </aside>

      <main className="flex flex-1 flex-col px-5 py-8 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 self-start rounded-lg lg:hidden">
          <BrandMark />
          <BrandWordmark className="text-zinc-900" />
        </Link>
        <div className={cn("m-auto w-full py-10", wide ? "max-w-2xl" : "max-w-sm")}>
          <h1 className="font-display text-[30px] leading-tight font-medium text-zinc-900">
            {title}
          </h1>
          {description && <p className="mt-2 text-sm text-zinc-500">{description}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
