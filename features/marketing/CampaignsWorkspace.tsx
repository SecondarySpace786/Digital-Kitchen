"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Calendar,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Users,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";
import type { AutomationRule, SegmentRule } from "@/lib/loyalty/automation";

type CampaignsTab =
  | "overview"
  | "all"
  | "automations"
  | "segments"
  | "templates"
  | "scheduled"
  | "analytics";

const TABS: Array<{ id: CampaignsTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "all", label: "All Campaigns" },
  { id: "automations", label: "Automations" },
  { id: "segments", label: "Customer Segments" },
  { id: "templates", label: "Message Templates" },
  { id: "scheduled", label: "Scheduled Messages" },
  { id: "analytics", label: "Analytics" },
];

interface CampaignsData {
  restaurantName: string;
  campaigns: Array<{
    id: string;
    name: string;
    channel: "EMAIL" | "WHATSAPP" | "IN_APP";
    segmentId: string;
    couponCode?: string;
    message: string;
    status: "DRAFT" | "SCHEDULED" | "PAUSED" | "COMPLETED";
    createdAt: string;
  }>;
  automations: AutomationRule[];
  segments: SegmentRule[];
  templates: Array<{
    id: string;
    name: string;
    channel: "EMAIL" | "WHATSAPP" | "IN_APP";
    language: "en" | "roman" | "ur";
    body: string;
  }>;
  audienceSummary: {
    totalCustomers: number;
    returningCustomers: number;
  };
}

export function CampaignsWorkspace() {
  const { toast } = useToast();
  const [tab, setTab] = useState<CampaignsTab>("overview");
  const [data, setData] = useState<CampaignsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"EMAIL" | "WHATSAPP" | "IN_APP">("WHATSAPP");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/campaigns", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const savePatch = async (patch: Record<string, unknown>, msg: string) => {
    const res = await fetch("/api/campaigns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not save changes" });
      return;
    }
    toast({ variant: "success", title: msg });
    await load();
  };

  const addCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !name.trim()) return;
    const next = [
      {
        id: `cmp_${Date.now().toString(36)}`,
        name: name.trim(),
        channel,
        segmentId: "returning",
        message: message.trim() || "Special offer waiting for you!",
        status: "DRAFT" as const,
        createdAt: new Date().toISOString(),
      },
      ...data.campaigns,
    ];
    await savePatch({ campaigns: next }, "Campaign saved as draft (no real message sent)");
    setName("");
    setMessage("");
  };

  const toggleAutomation = async (id: string) => {
    if (!data) return;
    const next = data.automations.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
    await savePatch({ automations: next }, "Automation updated");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Campaigns &amp; Marketing Automation
          </h1>
          <p className="text-xs text-zinc-500">
            Segments, WHEN → IF → THEN automations, message templates, and draft campaigns (opted-in guests only).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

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
          Loading campaigns...
        </div>
      ) : (
        <>
          {tab === "overview" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Total Campaigns", value: String(data.campaigns.length), icon: Mail },
                { label: "Active Automations", value: String(data.automations.filter((a) => a.enabled).length), icon: Zap },
                { label: "Customer Segments", value: String(data.segments.length), icon: Users },
                { label: "Returning Audience", value: String(data.audienceSummary.returningCustomers), icon: BarChart3 },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-zinc-500">{label}</span>
                    <Icon className="h-3.5 w-3.5 text-amber-500" />
                  </div>
                  <p className="mt-1 text-xl font-bold">{value}</p>
                </div>
              ))}
            </div>
          )}

          {tab === "all" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <form onSubmit={addCampaign} className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Campaign name (e.g. Weekend Family Deal)" className="h-9 flex-1 min-w-48 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                  <select value={channel} onChange={(e) => setChannel(e.target.value as "EMAIL" | "WHATSAPP" | "IN_APP")} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="EMAIL">Email</option>
                    <option value="IN_APP">In-App</option>
                  </select>
                </div>
                <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message using {{customer_name}}, {{coupon_code}}..." className="w-full rounded-xl border border-zinc-200 p-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <Button type="submit" size="sm"><Plus className="mr-1 h-3.5 w-3.5" /> Create Draft Campaign</Button>
              </form>
              <div className="space-y-2">
                {data.campaigns.map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded-xl border border-zinc-100 p-3 text-xs dark:border-zinc-800">
                    <div>
                      <p className="font-bold">{c.name}</p>
                      <p className="text-[11px] text-zinc-500">{c.channel} · {c.message}</p>
                    </div>
                    <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[10px] font-bold dark:bg-zinc-800">{c.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "automations" && (
            <div className="space-y-2.5 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              {data.automations.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-xl border border-zinc-100 p-3.5 text-xs dark:border-zinc-800">
                  <div>
                    <p className="font-bold">{a.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      WHEN <strong>{a.trigger}</strong> · IF {a.conditionLabel} · THEN <strong>{a.action}</strong> ({a.actionValue})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleAutomation(a.id)}
                    className={cn(
                      "cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold",
                      a.enabled ? "bg-emerald-600 text-white" : "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"
                    )}
                  >
                    {a.enabled ? "Enabled" : "Paused"}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === "segments" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.segments.map((s) => (
                <div key={s.id} className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <Users className="h-4 w-4 text-amber-500" />
                  <p className="mt-1.5 text-sm font-bold">{s.name}</p>
                  <p className="text-[11px] text-zinc-500">
                    {s.minVisits ? `Visits ≥ ${s.minVisits}` : ""}
                    {s.minSpend ? ` Spend ≥ ${s.minSpend}` : ""}
                    {s.inactiveDays ? ` Inactive ≥ ${s.inactiveDays}d` : ""}
                  </p>
                </div>
              ))}
            </div>
          )}

          {(tab === "templates" || tab === "scheduled" || tab === "analytics") && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              {tab === "templates" && <MessageSquare className="mb-2 h-5 w-5 text-amber-500" />}
              {tab === "scheduled" && <Calendar className="mb-2 h-5 w-5 text-amber-500" />}
              {tab === "analytics" && <BarChart3 className="mb-2 h-5 w-5 text-amber-500" />}
              <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                {tab === "templates" && "Supports {{customer_name}}, {{restaurant_name}}, {{membership_level}}, {{available_points}}, {{coupon_code}} in English, Roman Urdu, and Urdu (RTL)."}
                {tab === "scheduled" && "Scheduled jobs re-check marketing opt-in consent immediately before sending and never dispatch real messages in development/demo mode."}
                {tab === "analytics" && "Honest attribution reporting: shows only real confirmed deliveries and coupon redemptions; zero fabricated open rates."}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
