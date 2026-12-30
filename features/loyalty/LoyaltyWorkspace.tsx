"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Award,
  Coins,
  Gift,
  Plus,
  RefreshCw,
  Share2,
  Stamp,
  Ticket,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { useToast } from "@/components/ui/ToastProvider";
import { DigitalMembershipCard } from "@/features/loyalty/DigitalMembershipCard";
import { cn, formatCurrency } from "@/lib/utils";
import type { LoyaltyRulesConfig, MembershipTierConfig } from "@/lib/loyalty/engine";
import type { CouponRule } from "@/lib/loyalty/coupons";

type LoyaltyTab =
  | "overview"
  | "members"
  | "tiers"
  | "history"
  | "rewards"
  | "coupons"
  | "stamps"
  | "referrals";

const TABS: Array<{ id: LoyaltyTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "members", label: "Members" },
  { id: "tiers", label: "Membership Levels" },
  { id: "history", label: "Points History" },
  { id: "rewards", label: "Reward Store" },
  { id: "coupons", label: "Coupons" },
  { id: "stamps", label: "Stamp Cards" },
  { id: "referrals", label: "Referrals" },
];

interface LoyaltyPayload {
  restaurantName: string;
  currency: string;
  rules: LoyaltyRulesConfig;
  tiers: MembershipTierConfig[];
  coupons: CouponRule[];
  rewards: Array<{ id: string; name: string; pointsRequired: number; type: string; isActive: boolean }>;
  stampCards: Array<{ id: string; title: string; targetStamps: number; rewardText: string; isActive: boolean }>;
  members: Array<{
    id: string;
    membershipId: string;
    referralCode: string;
    name: string;
    email: string | null;
    phone: string | null;
    loyaltyPoints: number;
    totalVisits: number;
    totalSpend: number;
    tier: MembershipTierConfig;
    nextTier: MembershipTierConfig | null;
    spendRemaining: number;
    progressPercent: number;
  }>;
  transactions: Array<{
    id: string;
    customerName: string;
    orderNumber: string | null;
    pointsDelta: number;
    reason: string;
    createdAt: string;
  }>;
  kpis: {
    totalMembers: number;
    returningMembers: number;
    totalIssued: number;
    totalRedeemed: number;
    availablePoints: number;
    ledgerReconciledBalance: number;
    estimatedRewardValue: number;
    activeCoupons: number;
  };
}

export function LoyaltyWorkspace() {
  const { toast } = useToast();
  const [tab, setTab] = useState<LoyaltyTab>("overview");
  const [data, setData] = useState<LoyaltyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [couponCode, setCouponCode] = useState("");
  const [couponValue, setCouponValue] = useState("15");
  const [rewardName, setRewardName] = useState("");
  const [rewardPts, setRewardPts] = useState("250");
  const [stampTitle, setStampTitle] = useState("");
  const [stampTarget, setStampTarget] = useState("5");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/loyalty", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const savePartial = async (patch: Record<string, unknown>, message: string) => {
    const res = await fetch("/api/loyalty", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not save change" });
      return;
    }
    toast({ variant: "success", title: message });
    await load();
  };

  const addCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !couponCode.trim()) return;
    const next: CouponRule[] = [
      ...data.coupons,
      {
        id: `cpn_${Date.now().toString(36)}`,
        code: couponCode.trim().toUpperCase(),
        name: `${couponCode.trim().toUpperCase()} Promo`,
        discountType: "PERCENT",
        discountValue: Number(couponValue) || 10,
        minOrderAmount: 1000,
        maxDiscountCap: 500,
        isActive: true,
      },
    ];
    await savePartial({ coupons: next }, "Coupon created");
    setCouponCode("");
  };

  const addReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !rewardName.trim()) return;
    const next = [
      ...data.rewards,
      {
        id: `rwd_${Date.now().toString(36)}`,
        name: rewardName.trim(),
        pointsRequired: Math.max(10, Number(rewardPts) || 100),
        type: "FREE_ITEM",
        isActive: true,
      },
    ];
    await savePartial({ rewards: next }, "Reward added to store");
    setRewardName("");
  };

  const addStampCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !stampTitle.trim()) return;
    const next = [
      ...data.stampCards,
      {
        id: `stp_${Date.now().toString(36)}`,
        title: stampTitle.trim(),
        targetStamps: Math.max(2, Number(stampTarget) || 5),
        rewardText: "1 Free Item",
        isActive: true,
      },
    ];
    await savePartial({ stampCards: next }, "Stamp card created");
    setStampTitle("");
  };

  const topMember = data?.members[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Loyalty &amp; Rewards
          </h1>
          <p className="text-xs text-zinc-500">
            Memberships, points ledger, reward store, coupons, stamp cards, and referrals.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {/* Responsive Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors",
              tab === t.id
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-xs text-zinc-500">
          Loading loyalty data...
        </div>
      ) : (
        <>
          {tab === "overview" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: "Total Members", value: String(data.kpis.totalMembers), icon: Users },
                  { label: "Returning", value: String(data.kpis.returningMembers), icon: Award },
                  { label: "Points Issued", value: data.kpis.totalIssued.toLocaleString(), icon: Coins },
                  { label: "Redeemed", value: data.kpis.totalRedeemed.toLocaleString(), icon: Gift },
                  { label: "Active Coupons", value: String(data.kpis.activeCoupons), icon: Ticket },
                  { label: "Reward Liability", value: formatCurrency(data.kpis.estimatedRewardValue, data.currency), icon: Wallet },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-zinc-500">{label}</span>
                      <Icon className="h-3.5 w-3.5 text-amber-500" />
                    </div>
                    <p className="mt-1 text-lg font-bold text-zinc-900 dark:text-zinc-100">{value}</p>
                  </div>
                ))}
              </div>

              {topMember && (
                <div className="max-w-md">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Top Member Digital Card Preview
                  </p>
                  <DigitalMembershipCard
                    restaurantName={data.restaurantName}
                    customerName={topMember.name}
                    membershipId={topMember.membershipId}
                    tierName={topMember.tier.name}
                    accentColor={topMember.tier.accentColor}
                    availablePoints={topMember.loyaltyPoints}
                    progressPercent={topMember.progressPercent}
                    nextTierName={topMember.nextTier?.name}
                    spendRemaining={topMember.spendRemaining}
                    currency={data.currency}
                    referralCode={topMember.referralCode}
                  />
                </div>
              )}
            </div>
          )}

          {tab === "members" && (
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-100 text-[11px] uppercase text-zinc-500 dark:border-zinc-800">
                    <th className="py-2 pr-3">Member ID</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2 pr-3">Points</th>
                    <th className="py-2 pr-3">Visits</th>
                    <th className="py-2">Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {data.members.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">{m.membershipId}</td>
                      <td className="py-2.5 pr-3 font-semibold">{m.name}</td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: m.tier.accentColor }}>
                          {m.tier.name}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-amber-600">{m.loyaltyPoints}</td>
                      <td className="py-2.5 pr-3">{m.totalVisits}</td>
                      <td className="py-2.5">{formatCurrency(m.totalSpend, data.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "tiers" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {data.tiers.map((tier) => (
                <div key={tier.id} className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <span className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: tier.accentColor }}>
                    {tier.name}
                  </span>
                  <p className="mt-2 text-lg font-bold">{tier.pointsMultiplier}x pts</p>
                  <p className="text-[11px] text-zinc-500">Min Spend: {formatCurrency(tier.minSpend, data.currency)}</p>
                  <p className="text-[11px] text-zinc-500">Min Orders: {tier.minOrders}</p>
                  <p className="mt-1 text-[11px] font-semibold text-emerald-600">
                    {tier.discountPercent > 0 ? `${tier.discountPercent}% discount` : "Standard rate"}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === "history" && (
            <div className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              {data.transactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl border border-zinc-100 px-3 py-2 text-xs dark:border-zinc-800">
                  <div>
                    <p className="font-semibold">{t.customerName} — {t.reason}</p>
                    <p className="text-[11px] text-zinc-500">{t.orderNumber ? `Order ${t.orderNumber}` : "Loyalty event"} · <TimeAgo date={t.createdAt} /></p>
                  </div>
                  <span className={cn("font-bold", t.pointsDelta >= 0 ? "text-emerald-600" : "text-rose-600")}>
                    {t.pointsDelta >= 0 ? `+${t.pointsDelta}` : t.pointsDelta} pts
                  </span>
                </div>
              ))}
              {data.transactions.length === 0 && (
                <p className="py-4 text-center text-xs text-zinc-500">No loyalty transactions recorded yet.</p>
              )}
            </div>
          )}

          {tab === "rewards" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <form onSubmit={addReward} className="flex flex-wrap gap-2">
                <input required value={rewardName} onChange={(e) => setRewardName(e.target.value)} placeholder="Reward (e.g. Free Zinger Burger)" className="h-9 flex-1 min-w-48 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <input type="number" min={10} value={rewardPts} onChange={(e) => setRewardPts(e.target.value)} placeholder="Points" className="h-9 w-28 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <Button type="submit" size="sm"><Plus className="mr-1 h-3.5 w-3.5" /> Add Reward</Button>
              </form>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.rewards.map((r) => (
                  <div key={r.id} className="rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
                    <Gift className="h-4 w-4 text-amber-500" />
                    <p className="mt-1.5 text-sm font-bold">{r.name}</p>
                    <p className="text-xs font-semibold text-amber-600">{r.pointsRequired} points</p>
                  </div>
                ))}
                {data.rewards.length === 0 && (
                  <p className="text-xs text-zinc-500">Add your first reward above.</p>
                )}
              </div>
            </div>
          )}

          {tab === "coupons" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <form onSubmit={addCoupon} className="flex flex-wrap gap-2">
                <input required value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Code (e.g. WELCOME20)" className="h-9 flex-1 min-w-40 rounded-xl border border-zinc-200 px-3 text-xs uppercase dark:border-zinc-700 dark:bg-zinc-800" />
                <input type="number" min={1} max={100} value={couponValue} onChange={(e) => setCouponValue(e.target.value)} placeholder="% off" className="h-9 w-24 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <Button type="submit" size="sm"><Plus className="mr-1 h-3.5 w-3.5" /> Add Coupon</Button>
              </form>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.coupons.map((c) => (
                  <div key={c.id} className="rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
                    <p className="font-mono text-sm font-bold text-amber-600">{c.code}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {c.discountValue}% off · Min {formatCurrency(c.minOrderAmount, data.currency)}
                    </p>
                  </div>
                ))}
                {data.coupons.length === 0 && (
                  <p className="text-xs text-zinc-500">No coupons configured yet.</p>
                )}
              </div>
            </div>
          )}

          {tab === "stamps" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <form onSubmit={addStampCard} className="flex flex-wrap gap-2">
                <input required value={stampTitle} onChange={(e) => setStampTitle(e.target.value)} placeholder="Card (e.g. Buy 5 Burgers, Get 1 Free)" className="h-9 flex-1 min-w-48 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <input type="number" min={2} max={20} value={stampTarget} onChange={(e) => setStampTarget(e.target.value)} placeholder="Stamps" className="h-9 w-24 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <Button type="submit" size="sm"><Plus className="mr-1 h-3.5 w-3.5" /> Add Stamp Card</Button>
              </form>
              <div className="grid gap-3 sm:grid-cols-2">
                {data.stampCards.map((s) => (
                  <div key={s.id} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                    <div className="flex items-center gap-2">
                      <Stamp className="h-4 w-4 text-amber-500" />
                      <p className="text-sm font-bold">{s.title}</p>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">Target: {s.targetStamps} stamps · Reward: {s.rewardText}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "referrals" && (
            <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <Share2 className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold">Referral Program</h3>
              </div>
              <p className="text-xs text-zinc-500">
                Referrer earns <strong>{data.rules.referralReferrerPoints} pts</strong> after an eligible first order; new guest gets <strong>{data.rules.referralRefereeDiscountPercent}% off</strong>.
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.members.slice(0, 9).map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-xl border border-zinc-100 px-3 py-2 text-xs dark:border-zinc-800">
                    <span className="font-semibold">{m.name}</span>
                    <span className="font-mono text-amber-600">{m.referralCode}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
