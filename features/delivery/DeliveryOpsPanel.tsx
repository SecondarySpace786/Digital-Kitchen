"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bike,
  Calculator,
  MapPin,
  Plus,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency } from "@/lib/utils";
import {
  calculateDeliveryFee,
  type DeliveryZoneConfig,
} from "@/lib/delivery/pricing";

interface OpsData {
  currency: string;
  autoAssignEnabled: boolean;
  maxSimultaneousDeliveries: number;
  staleGpsMinutes: number;
  otpRequired: boolean;
  scheduledDeliveryEnabled: boolean;
  zones: DeliveryZoneConfig[];
  riderSummaries: Array<{
    riderId: string;
    riderName: string;
    isAvailable: boolean;
    vehicleType: string;
    completedDeliveries: number;
    totalCodCollected: number;
    cashAlreadySubmitted: number;
    outstandingCodCash: number;
    totalDeliveryEarnings: number;
    totalTips: number;
    netPayableToRider: number;
  }>;
}

type OpsTab = "zones" | "settlements" | "calculator";

export function DeliveryOpsPanel() {
  const { toast } = useToast();
  const [tab, setTab] = useState<OpsTab>("zones");
  const [data, setData] = useState<OpsData | null>(null);
  const [loading, setLoading] = useState(true);

  // Fee quote calculator inputs
  const [quoteKm, setQuoteKm] = useState("4");
  const [quoteSubtotal, setQuoteSubtotal] = useState("1500");
  const [quoteMemberFree, setQuoteMemberFree] = useState(false);

  // Add zone form
  const [zoneName, setZoneName] = useState("");
  const [zoneMaxKm, setZoneMaxKm] = useState("12");
  const [zoneBase, setZoneBase] = useState("250");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/delivery/ops", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !zoneName.trim()) return;
    const maxKm = Math.max(1, Number(zoneMaxKm) || 10);
    const next: DeliveryZoneConfig[] = [
      ...data.zones,
      {
        id: `zone_${Date.now().toString(36)}`,
        name: zoneName.trim(),
        isActive: true,
        priority: data.zones.length + 1,
        minKm: 0,
        maxKm,
        minOrderAmount: 500,
        baseCharge: Math.max(0, Number(zoneBase) || 100),
        includedKm: Math.min(3, maxKm),
        extraPerKm: 30,
        freeDeliveryThreshold: null,
        codAllowed: true,
        estimatedMinutesMin: 30,
        estimatedMinutesMax: 50,
      },
    ];
    const res = await fetch("/api/delivery/ops", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zones: next }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not add delivery zone" });
      return;
    }
    toast({ variant: "success", title: "Delivery zone saved" });
    setZoneName("");
    await load();
  };

  const quote = data
    ? calculateDeliveryFee({
        distanceKm: Number(quoteKm) || 0,
        orderSubtotal: Number(quoteSubtotal) || 0,
        zones: data.zones,
        membershipFreeDelivery: quoteMemberFree,
      })
    : null;

  return (
    <div className="mt-6 space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            Delivery Logistics Hub (Zones, COD &amp; Settlements)
          </h2>
          <p className="text-xs text-zinc-500">
            Distance-based zone pricing, rider earnings reconciliation, and COD tracking kept separate from rider payouts.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-800/50">
        {(
          [
            ["zones", "Delivery Zones", MapPin],
            ["settlements", "Rider COD & Settlements", Wallet],
            ["calculator", "Fee Quote Calculator", Calculator],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              tab === id
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-white dark:text-zinc-300"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        <p className="text-xs text-zinc-500">Loading delivery operations...</p>
      ) : (
        <>
          {tab === "zones" && (
            <div className="space-y-4">
              <form onSubmit={addZone} className="flex flex-wrap gap-2">
                <input
                  required
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  placeholder="Zone name (e.g. Zone D — Cantt)"
                  className="h-9 flex-1 min-w-44 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
                />
                <input
                  type="number"
                  min={1}
                  value={zoneMaxKm}
                  onChange={(e) => setZoneMaxKm(e.target.value)}
                  placeholder="Max km"
                  className="h-9 w-24 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
                />
                <input
                  type="number"
                  min={0}
                  value={zoneBase}
                  onChange={(e) => setZoneBase(e.target.value)}
                  placeholder="Base fee"
                  className="h-9 w-28 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
                />
                <Button type="submit" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add Zone
                </Button>
              </form>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.zones.map((z) => (
                  <div
                    key={z.id}
                    className="rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{z.name}</p>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        {z.minKm}–{z.maxKm} km
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                      Base: <strong>{formatCurrency(z.baseCharge, data.currency)}</strong> · +{formatCurrency(z.extraPerKm, data.currency)}/km after {z.includedKm} km
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Min order {formatCurrency(z.minOrderAmount, data.currency)} · ETA {z.estimatedMinutesMin}–{z.estimatedMinutesMax} min
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "settlements" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-100 text-[11px] uppercase text-zinc-500 dark:border-zinc-800">
                    <th className="py-2 pr-3">Rider</th>
                    <th className="py-2 pr-3">Deliveries</th>
                    <th className="py-2 pr-3">COD Collected</th>
                    <th className="py-2 pr-3">Outstanding COD</th>
                    <th className="py-2 pr-3">Earnings + Tips</th>
                    <th className="py-2">Net Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {data.riderSummaries.map((r) => (
                    <tr key={r.riderId}>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <Bike className="h-3.5 w-3.5 text-amber-500" />
                          {r.riderName}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">{r.completedDeliveries}</td>
                      <td className="py-2.5 pr-3">{formatCurrency(r.totalCodCollected, data.currency)}</td>
                      <td className="py-2.5 pr-3 font-bold text-rose-600">{formatCurrency(r.outstandingCodCash, data.currency)}</td>
                      <td className="py-2.5 pr-3">{formatCurrency(r.totalDeliveryEarnings + r.totalTips, data.currency)}</td>
                      <td className="py-2.5 font-bold text-emerald-600">{formatCurrency(r.netPayableToRider, data.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.riderSummaries.length === 0 && (
                <p className="py-4 text-center text-xs text-zinc-500">No riders registered yet.</p>
              )}
            </div>
          )}

          {tab === "calculator" && quote && (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold">Distance (km)</span>
                  <input type="number" min={0} step="0.5" value={quoteKm} onChange={(e) => setQuoteKm(e.target.value)} className="block h-9 w-28 rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold">Order Subtotal</span>
                  <input type="number" min={0} value={quoteSubtotal} onChange={(e) => setQuoteSubtotal(e.target.value)} className="block h-9 w-36 rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
                </label>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 text-xs font-medium">
                  <input type="checkbox" checked={quoteMemberFree} onChange={(e) => setQuoteMemberFree(e.target.checked)} className="h-4 w-4 accent-amber-600" />
                  Free delivery perk
                </label>
              </div>
              <div className="rounded-xl bg-white p-3 text-xs dark:bg-zinc-900">
                {quote.eligible ? (
                  <p>
                    Zone: <strong>{quote.zone?.name}</strong> · Original Fee: <strong>{formatCurrency(quote.originalFee, data.currency)}</strong> · Discount: <strong>{formatCurrency(quote.discountApplied, data.currency)}</strong> · Customer Pays: <strong className="text-emerald-600">{formatCurrency(quote.finalFee, data.currency)}</strong> · ETA: <strong>{quote.etaText}</strong>
                  </p>
                ) : (
                  <p className="font-semibold text-rose-600">{quote.reason}</p>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
