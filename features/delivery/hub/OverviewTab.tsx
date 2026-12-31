"use client";

import React from "react";
import { AlertTriangle, Banknote, Bike, CalendarClock, ChefHat, CheckCircle2, ClipboardCheck, Clock, HandCoins, Package, PackageCheck, PackageX, Receipt, Sparkles, Timer, Truck, UserCheck, UserSearch, Users, Wallet, XCircle, type LucideIcon } from "lucide-react";
import { Loading, Problem } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency, wrappable } from "@/lib/utils";
import type { DeliveryOverview } from "@/services/delivery/board.service";
import { PeriodPicker, useKept, usePeriod } from "./parts";

type Go = (change: Record<string, string | null>) => void;
interface Card { label: string; value: string; note: string; icon: LucideIcon; to: Record<string, string>; alert?: boolean }

export function OverviewTab({ go, mayManage, maySettle }: { go: Go; mayManage: boolean; maySettle: boolean }) {
  const { state, setState, query } = usePeriod();
  const { data, error, loading, refresh } = useFetched<DeliveryOverview>(query && `/api/delivery/board?${new URLSearchParams(query)}`, [...TOPICS.delivery, ...TOPICS.riderMoney]);
  const view = useKept(data);
  if (!view) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const { now, riders, totals, cash } = view;
  const money = (value: number) => formatCurrency(value, view.currency);
  const orders = (group: string) => ({ tab: "orders", group });
  const past = (group: string) => ({ tab: "orders", group, ...(query ?? {}) });
  const sections: [string, string, Card[]][] = [
    ["Right now", "Orders that need someone", [
      { label: "New", value: String(now.new), note: "Last 30 minutes", icon: Sparkles, to: orders("new") }, { label: "Awaiting Approval", value: String(now.approval), note: "Approve or reject", icon: ClipboardCheck, to: orders("approval"), alert: now.approval > 0 },
      { label: "Preparing", value: String(now.preparing), note: "In the kitchen", icon: ChefHat, to: orders("preparing") }, { label: "Ready for Pickup", value: String(now.ready), note: "Food is packed", icon: Package, to: orders("ready") },
      { label: "Awaiting Rider", value: String(now.awaitingRider), note: "Nobody assigned", icon: UserSearch, to: orders("awaiting_rider"), alert: now.awaitingRider > 0 }, { label: "Assigned", value: String(now.assigned), note: "Rider is coming", icon: UserCheck, to: orders("assigned") },
      { label: "Out for Delivery", value: String(now.out), note: "On the road", icon: Truck, to: orders("out") }, { label: "Scheduled", value: String(now.scheduled), note: "For later", icon: CalendarClock, to: orders("scheduled") },
      ...(now.late ? [{ label: "Running Late", value: String(now.late), note: "Past the promised time", icon: AlertTriangle, to: orders("late"), alert: true }] : []), ...(now.decide ? [{ label: "Needs a Decision", value: String(now.decide), note: "Failed or returned", icon: PackageX, to: orders("decide"), alert: true }] : []),
    ]],
    ["Riders", "Right now", [
      { label: "Online Riders", value: String(riders.online), note: "On duty", icon: Users, to: { tab: "riders" } }, { label: "Available Riders", value: String(riders.available), note: "Can take an order", icon: Bike, to: { tab: "riders" } }, { label: "Busy Riders", value: String(riders.busy), note: "With an order", icon: Truck, to: { tab: "map" } },
    ]],
    ["Results", `${view.period.from} to ${view.period.to}`, [
      { label: "Total Deliveries", value: String(totals.total), note: "Orders placed", icon: Receipt, to: past("all") }, { label: state.period === "today" ? "Delivered Today" : "Delivered", value: String(totals.delivered), note: "Handed over", icon: CheckCircle2, to: past("delivered") },
      { label: "Failed", value: String(totals.failed), note: "Not handed over", icon: PackageX, to: past("failed") }, { label: "Cancelled", value: String(totals.cancelled), note: "Before delivery", icon: XCircle, to: past("cancelled") },
      { label: "Average Delivery Time", value: totals.averageMinutes === null ? "–" : `${totals.averageMinutes} min`, note: "Order to door", icon: Timer, to: { tab: "analytics" } }, { label: "On-Time Rate", value: totals.onTime === null ? "–" : `${totals.onTime}%`, note: "Within the promised time", icon: Clock, to: { tab: "analytics" } },
      { label: "Delivery Order Revenue", value: money(totals.foodSales), note: "Food, without fees or tax", icon: Banknote, to: { tab: "analytics" } }, { label: "Delivery Charges", value: money(totals.fees), note: "Paid by customers", icon: PackageCheck, to: { tab: "analytics" } },
    ]],
    ["Cash with riders", "Not part of revenue", [
      { label: "Outstanding Rider Cash", value: money(cash.outstanding), note: `${cash.riders} ${cash.riders === 1 ? "rider" : "riders"}`, icon: Wallet, to: { tab: maySettle ? "settlements" : "riders" }, alert: cash.outstanding > 0 }, { label: "Pending Settlements", value: String(cash.settlements), note: "Waiting, part paid or disputed", icon: HandCoins, to: { tab: maySettle ? "settlements" : "riders" } },
    ]],
  ];
  return (
    <div className={cn("space-y-5 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2"><PeriodPicker state={state} setState={setState} /><span className="text-[11px] text-zinc-500">The dates change the results. The other figures are live.</span></div>
      {error && <Problem text={error} retry={refresh} />}
      {sections.map(([title, note, cards]) => (
        <section key={title} aria-label={title}>
          <h2 className="mb-2 text-sm font-bold text-zinc-900">{title} <span className="ml-1 text-[11px] font-normal text-zinc-500">{note}</span></h2>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
            {cards.map(({ label, value, note: detail, icon: Icon, to, alert }) => (
              <button key={label} type="button" onClick={() => go(to)} disabled={!mayManage && to.tab !== "settlements"} className={cn("min-w-0 cursor-pointer rounded-2xl border bg-white p-3.5 text-left shadow-xs transition-colors enabled:hover:border-amber-300 disabled:cursor-default", alert ? "border-amber-300" : "border-zinc-200")}>
                <span className="flex items-start justify-between gap-2 text-[11px] font-semibold text-zinc-500"><span className="min-w-0 break-words">{label}</span><Icon className={cn("h-4 w-4 shrink-0", alert ? "text-amber-600" : "text-zinc-400")} /></span>
                <span className="mt-1.5 block text-xl font-bold break-words text-zinc-900 tabular-nums">{wrappable(value)}</span><span className="mt-0.5 block text-[10px] text-zinc-500">{detail}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
