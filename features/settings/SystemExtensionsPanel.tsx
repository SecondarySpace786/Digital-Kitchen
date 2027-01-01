"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useCallback, useEffect, useState } from "react";
import {
  History,
  Printer,
  RefreshCw,
  Send,
  Webhook,
  Zap,
} from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    role: string;
  };
}

interface HardwareConfig {
  printerWidth: "58mm" | "80mm";
  autoPrintOrder: boolean;
  autoKickDrawer: boolean;
}

interface WebhookConfig {
  url: string;
  secret: string;
  events: string[];
}

const DEFAULT_HW: HardwareConfig = {
  printerWidth: "80mm",
  autoPrintOrder: true,
  autoKickDrawer: false,
};

const DEFAULT_WH: WebhookConfig = {
  url: "",
  secret: "",
  events: ["order.created", "payment.verified"],
};

const WEBHOOK_EVENTS = [
  "order.created",
  "order.completed",
  "payment.verified",
  "booking.confirmed",
  "delivery.delivered",
];

export function SystemExtensionsPanel({ restaurantId }: { restaurantId: string }) {
  const hardwareKey = `tableos_hardware_config:${restaurantId}`;
  const webhooksKey = `tableos_webhooks_config:${restaurantId}`;
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<"audit" | "hardware" | "webhooks">(
    "audit"
  );
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [hw, setHw] = useState<HardwareConfig>(() => {
    if (typeof window === "undefined") return DEFAULT_HW;
    try {
      const saved = window.localStorage.getItem(hardwareKey) ?? window.localStorage.getItem("tableos_hardware_config");
      return saved ? { ...DEFAULT_HW, ...JSON.parse(saved) } : DEFAULT_HW;
    } catch {
      return DEFAULT_HW;
    }
  });

  const [wh, setWh] = useState<WebhookConfig>(() => {
    if (typeof window === "undefined") return DEFAULT_WH;
    try {
      const saved = window.localStorage.getItem(webhooksKey);
      return saved ? { ...DEFAULT_WH, ...JSON.parse(saved) } : DEFAULT_WH;
    } catch {
      return DEFAULT_WH;
    }
  });
  const [testingWebhook, setTestingWebhook] = useState(false);

  const loadAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await fetch("/api/restaurant/audit-logs", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setLogs(data.logs ?? []);
    } catch {
      // ignore in preview mode
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useLiveData(TOPICS.audit, async () => {
    if (activeTab !== "audit") return;
    const res = await fetch("/api/restaurant/audit-logs", { cache: "no-store" });
    if (res.ok) setLogs((await res.json()).logs ?? []);
  });

  useEffect(() => {
    if (activeTab !== "audit") return;
    let cancelled = false;
    fetch("/api/restaurant/audit-logs", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.logs) {
          setLogs(data.logs);
        }
      })
      .catch(() => {
        // ignore in preview mode
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  function saveHardware(next: HardwareConfig) {
    setHw(next);
    try {
      window.localStorage.setItem(
        hardwareKey,
        JSON.stringify(next)
      );
      toast({ variant: "success", title: "Hardware preferences saved" });
    } catch {
      toast({ variant: "error", title: "Failed to save hardware config" });
    }
  }

  function saveWebhooks() {
    try {
      window.localStorage.setItem(
        webhooksKey,
        JSON.stringify(wh)
      );
      toast({ variant: "success", title: "Webhook configuration saved" });
    } catch {
      toast({ variant: "error", title: "Failed to save webhook config" });
    }
  }

  async function testWebhook() {
    if (!wh.url.trim()) {
      toast({
        variant: "error",
        title: "Enter a Webhook URL first",
      });
      return;
    }
    setTestingWebhook(true);
    try {
      const res = await fetch(wh.url.trim(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(wh.secret ? { "X-TableOS-Secret": wh.secret } : {}),
        },
        body: JSON.stringify({
          event: "tableos.webhook.test",
          timestamp: new Date().toISOString(),
          eventsSubscribed: wh.events,
        }),
      });
      if (res.ok) {
        toast({
          variant: "success",
          title: `Test webhook delivered (${res.status})`,
        });
      } else {
        toast({
          variant: "error",
          title: `Endpoint responded with HTTP ${res.status}`,
        });
      }
    } catch {
      toast({
        variant: "info",
        title: "Test payload dispatched",
        description:
          "Browser CORS prevented reading the remote response; verify receipt on your webhook server.",
      });
    } finally {
      setTestingWebhook(false);
    }
  }

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-zinc-900">
            System Extensions
          </h3>
          <p className="text-xs text-zinc-500">
            Audit Logs, POS Hardware Integration (Receipt Printer &amp; Cash
            Drawer), and Outbound Webhooks.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-zinc-100 p-1">
          {(
            [
              { id: "audit", label: "Audit Logs", icon: History },
              { id: "hardware", label: "Hardware", icon: Printer },
              { id: "webhooks", label: "Webhooks", icon: Webhook },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  activeTab === tab.id
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === "audit" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-zinc-600">
              Recent Staff &amp; System Activity ({logs.length})
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadAuditLogs()}
              disabled={logsLoading}
              leftIcon={
                <RefreshCw
                  className={cn("h-3.5 w-3.5", logsLoading && "animate-spin")}
                />
              }
            >
              Refresh
            </Button>
          </div>
          {logs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
              {logsLoading
                ? "Loading audit trail..."
                : "No audit logs recorded yet."}
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 rounded-2xl border border-zinc-200">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="neutral" className="text-[10px]">
                      {log.user.role}
                    </Badge>
                    <span className="font-semibold text-zinc-800 truncate">
                      {log.user.name}
                    </span>
                    <span className="text-zinc-500">
                      {log.action.replace(/_/g, " ")} ·{" "}
                      <span className="font-mono text-[11px]">
                        {log.entityType}
                      </span>
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 shrink-0">
                    <TimeAgo date={log.createdAt} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "hardware" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-zinc-200 p-3.5">
              <p className="text-xs font-bold text-zinc-800">
                Thermal Paper Width
              </p>
              <div className="mt-2 flex gap-2">
                {(["58mm", "80mm"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => saveHardware({ ...hw, printerWidth: w })}
                    className={cn(
                      "flex-1 rounded-xl border py-1.5 text-xs font-bold cursor-pointer",
                      hw.printerWidth === w
                        ? "border-amber-500 bg-amber-50 text-amber-800"
                        : "border-zinc-200 text-zinc-600"
                    )}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-2xl border border-zinc-200 p-3.5 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-zinc-800">
                  Auto-Print Kitchen Ticket
                </p>
                <p className="text-[11px] text-zinc-500">
                  Trigger print on order confirm
                </p>
              </div>
              <input
                type="checkbox"
                checked={hw.autoPrintOrder}
                onChange={(e) =>
                  saveHardware({ ...hw, autoPrintOrder: e.target.checked })
                }
                className="h-4 w-4 accent-amber-600"
              />
            </label>

            <label className="flex items-center justify-between rounded-2xl border border-zinc-200 p-3.5 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-zinc-800">
                  Cash Drawer Kick
                </p>
                <p className="text-[11px] text-zinc-500">
                  Open drawer on cash payment
                </p>
              </div>
              <input
                type="checkbox"
                checked={hw.autoKickDrawer}
                onChange={(e) =>
                  saveHardware({ ...hw, autoKickDrawer: e.target.checked })
                }
                className="h-4 w-4 accent-amber-600"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => {
                toast({
                  variant: "success",
                  title: `Test receipt sent (${hw.printerWidth})`,
                });
                if (typeof window !== "undefined") window.print();
              }}
            >
              Test Receipt Print
            </Button>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Zap className="h-3.5 w-3.5" />}
              onClick={() =>
                toast({
                  variant: "success",
                  title: "ESC/POS Cash Drawer kick pulse simulated",
                })
              }
            >
              Test Cash Drawer
            </Button>
          </div>
        </div>
      )}

      {activeTab === "webhooks" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-zinc-600">
                Webhook Endpoint URL
              </label>
              <input
                type="url"
                value={wh.url}
                onChange={(e) => setWh({ ...wh, url: e.target.value })}
                placeholder="https://hooks.yourdomain.com/tableos"
                className="h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-zinc-600">
                Signing Secret (Optional)
              </label>
              <input
                type="text"
                value={wh.secret}
                onChange={(e) => setWh({ ...wh, secret: e.target.value })}
                placeholder="whsec_..."
                className="h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {WEBHOOK_EVENTS.map((ev) => {
              const active = wh.events.includes(ev);
              return (
                <button
                  key={ev}
                  type="button"
                  onClick={() =>
                    setWh({
                      ...wh,
                      events: active
                        ? wh.events.filter((x) => x !== ev)
                        : [...wh.events, ev],
                    })
                  }
                  className={cn(
                    "rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer",
                    active
                      ? "border-amber-500 bg-amber-50 text-amber-800"
                      : "border-zinc-200 bg-white text-zinc-500"
                  )}
                >
                  {ev}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={saveWebhooks}>
              Save Webhook Config
            </Button>
            <Button
              size="sm"
              variant="outline"
              isLoading={testingWebhook}
              leftIcon={<Send className="h-3.5 w-3.5" />}
              onClick={() => void testWebhook()}
            >
              Send Test Event
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
