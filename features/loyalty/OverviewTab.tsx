"use client";

import React, { useState } from "react";
import { Award, Clock, Coins, Gift, Hourglass, Repeat, Share2, Ticket, TrendingUp, UserPlus, Users, Wallet, type LucideIcon } from "lucide-react";
import { BarList } from "@/components/charts/BarList";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { CARD, FIELD, Loading, Problem } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { PERIODS, type PeriodKey } from "@/lib/finance/period";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { LoyaltyOverview } from "@/services/loyalty/overview.service";

export const Chart = ({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) => (
  <section className={cn(CARD, "min-w-0", className)}><h3 className="text-sm font-bold text-zinc-900">{title}</h3>{note && <p className="text-[11px] text-zinc-500">{note}</p>}<div className="mt-3">{children}</div></section>
);

/** How a number moved against the period before. */
function change(now: number | null, before: number | null, unit = "%") {
  if (now === null || before === null) return "";
  if (unit === "pt") return now === before ? "Same as before" : `${now > before ? "+" : ""}${Math.round((now - before) * 10) / 10} points on before`;
  if (!before) return now ? "None before" : "";
  const percent = Math.round(((now - before) / before) * 100);
  return percent ? `${percent > 0 ? "+" : ""}${percent}% on before` : "Same as before";
}

export function OverviewTab() {
  const [period, setPeriod] = useState<PeriodKey>("this_month");
  const [dates, setDates] = useState({ from: "", to: "" });
  const complete = period !== "custom" || (dates.from && dates.to);
  const query = new URLSearchParams({ period, ...(period === "custom" ? dates : {}) });
  const { data, error, loading, refresh } = useFetched<LoyaltyOverview>(complete ? `/api/loyalty?${query}` : null, TOPICS.loyalty);
  const [kept, setKept] = useState(data);
  if (data && data !== kept) setKept(data);
  const view = data ?? kept;

  const cards = (d: LoyaltyOverview): [string, string, string, LucideIcon][] => {
    const { current: c, previous: p, now: n } = d;
    const num = (value: number) => value.toLocaleString();
    return [
      ["Total Members", num(n.totalMembers), "Right now", Users], ["Active Members", num(c.activeMembers), change(c.activeMembers, p.activeMembers), Award], ["New Members", num(c.newMembers), change(c.newMembers, p.newMembers), UserPlus],
      ["Returning Customers", num(c.returning), change(c.returning, p.returning), Repeat], ["Points Issued", num(c.issued), change(c.issued, p.issued), TrendingUp], ["Points Redeemed", num(c.redeemed), change(c.redeemed, p.redeemed), Coins],
      ["Available Points", num(n.available), "Right now", Wallet], ["Points Expired", num(c.expired), change(c.expired, p.expired), Clock], ["Pending Points", num(n.pending), "Set aside for unused rewards", Hourglass],
      ["Rewards Redeemed", num(c.rewardsRedeemed), change(c.rewardsRedeemed, p.rewardsRedeemed), Gift], ["Active Coupons", num(n.activeCoupons), "Right now", Ticket], ["Referral Conversions", num(c.referrals), change(c.referrals, p.referrals), Share2],
      ["Estimated Outstanding Reward Value", formatCurrency(n.outstandingValue, d.currency).replace(/\.00$/, ""), n.valueIsSet ? "Points at their checkout value" : "Estimated from your rewards", Wallet],
      ["Repeat Customer Rate", `${c.repeatRate}%`, change(c.repeatRate, p.repeatRate, "pt"), Repeat],
    ];
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} className={cn(FIELD, "w-auto")}>{PERIODS.map((p) => <option key={p} value={p}>{p.replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase())}</option>)}</select>
        {period === "custom" && (["from", "to"] as const).map((edge) => <input key={edge} type="date" aria-label={edge === "from" ? "From date" : "To date"} value={dates[edge]} max={edge === "from" ? dates.to || undefined : undefined} min={edge === "to" ? dates.from || undefined : undefined} onChange={(e) => setDates({ ...dates, [edge]: e.target.value })} className={cn(FIELD, "w-auto")} />)}
        {view && <span className="text-[11px] text-zinc-500">{view.period.from} to {view.period.to}, {view.timezone} time, compared with the period before</span>}
      </div>
      {error && <Problem text={error} retry={refresh} />}
      {!view ? !error && <Loading /> : (
        <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          {!view.enabled && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">The loyalty program is switched off. Customers keep their points but earn no new ones.</p>}
          <div className="motion-stagger grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7">
            {cards(view).map(([label, value, note, Icon]) => (
              <div key={label} className="flex min-w-0 flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs">
                <div className="flex items-start justify-between gap-1"><span className="text-[11px] font-medium text-zinc-500">{label}</span><Icon className="h-3.5 w-3.5 shrink-0 text-amber-500" /></div>
                <p className="mt-1 text-lg font-bold break-words text-zinc-900"><AnimatedCounter value={value} /></p>
                <p className="min-h-4 text-[10px] text-zinc-500">{note}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Points earned and redeemed"><ColumnChart rows={view.charts.points} series={[{ key: "issued", label: "Earned" }, { key: "redeemed", label: "Redeemed" }]} label="Points earned and redeemed" empty="No points moved in this period." /></Chart>
            <Chart title="Membership levels" note="All members right now"><BarList rows={view.charts.levels.map((l) => ({ name: l.name, value: l.members, color: l.color }))} empty="No members yet." /></Chart>
            <Chart title="Member growth" note="New members in each month of the last year"><ColumnChart rows={view.charts.growth} series={[{ key: "members", label: "New members" }]} label="New members by month" empty="Nobody has joined yet." /></Chart>
            <Chart title="Rewards used"><ColumnChart rows={view.charts.redemptions} series={[{ key: "rewards", label: "Rewards used" }]} label="Rewards used" empty="No rewards were used in this period." /></Chart>
            <Chart title="First and returning orders"><ColumnChart rows={view.charts.visits} series={[{ key: "first", label: "First orders" }, { key: "returning", label: "Returning orders" }]} label="First and returning orders" empty="No finished orders from known customers in this period." /></Chart>
            <Chart title="Most redeemed rewards"><BarList rows={view.charts.topRewards.map((r) => ({ name: r.name, value: r.used }))} empty="No rewards were used in this period." /></Chart>
            <Chart title="Membership upgrades"><BarList rows={view.charts.upgrades.map((u) => ({ name: `To ${u.name}`, value: u.upgrades }))} empty="Nobody moved up in this period." /></Chart>
            <Chart title="Campaigns" note="Messages sent, and orders that used the campaign's coupon"><BarList rows={view.charts.campaigns.map((c, i) => ({ name: view.charts.campaigns.findIndex((x) => x.name === c.name) === i ? c.name : `${c.name} (${i + 1})`, value: c.sent, note: `${c.orders} orders` }))} empty="No campaign went out in this period." /></Chart>
          </div>
        </div>
      )}
    </div>
  );
}
