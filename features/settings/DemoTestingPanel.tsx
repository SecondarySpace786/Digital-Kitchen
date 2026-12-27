"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Database,
  Download,
  ExternalLink,
  FlaskConical,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";
import type { DemoPresetKey, HistoricalRangeKey } from "@/lib/demo/config";
import type { DemoGenerationSummary, DemoModuleInfo } from "@/services/demo/registry";
import type { DemoScenarioDef, SimulationTickEvent } from "@/services/demo/simulation.service";

interface DemoStatusResponse {
  allowed: boolean;
  status: {
    exists: boolean;
    workspace: {
      id: string;
      name: string;
      slug: string;
      currency: string;
      timezone: string;
      updatedAt: string;
    } | null;
    counts: Record<string, number> | null;
    totalRecords: number;
  };
  modules: DemoModuleInfo[];
  scenarios: DemoScenarioDef[];
}

const SPEED_OPTIONS = [
  { label: "Slow (60s)", ms: 60_000 },
  { label: "Normal (15s)", ms: 15_000 },
  { label: "Busy (5s)", ms: 5_000 },
  { label: "Rush (2s)", ms: 2_000 },
] as const;

export function DemoTestingPanel() {
  const { toast } = useToast();
  const [data, setData] = useState<DemoStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [preset, setPreset] = useState<DemoPresetKey>("medium");
  const [range, setRange] = useState<HistoricalRangeKey>("90d");
  const [seed, setSeed] = useState("tableos-demo-2026");
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [lastSummary, setLastSummary] = useState<DemoGenerationSummary | null>(null);

  // Live Simulation state (browser-driven, Vercel-safe)
  const [simState, setSimState] = useState<"stopped" | "running" | "paused">("stopped");
  const [simIntervalMs, setSimIntervalMs] = useState(15_000);
  const [simEvents, setSimEvents] = useState<SimulationTickEvent[]>([]);
  const [simTicks, setSimTicks] = useState(0);
  const simMaxTicks = 50;
  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/demo", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as DemoStatusResponse;
      setData(json);
      setSelectedModules((prev) =>
        prev.length > 0 ? prev : json.modules.map((m) => m.id)
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimState("stopped");
  }, []);

  const runTick = useCallback(async () => {
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "simulate" }),
      });
      if (!res.ok) return;
      const payload = await res.json();
      if (payload?.event) {
        setSimEvents((prev) => [payload.event as SimulationTickEvent, ...prev].slice(0, 20));
        setSimTicks((prev) => {
          const next = prev + 1;
          if (next >= simMaxTicks) {
            stopSimulation();
          }
          return next;
        });
      }
    } catch {
      // ignore transient errors
    }
  }, [stopSimulation]);

  useEffect(() => {
    if (simState !== "running") {
      if (simTimerRef.current) {
        clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
      return;
    }
    void runTick();
    simTimerRef.current = setInterval(() => {
      void runTick();
    }, simIntervalMs);
    return () => {
      if (simTimerRef.current) {
        clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
    };
  }, [simState, simIntervalMs, runTick]);

  const postAction = async (body: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Demo action failed",
          description: json?.error?.message ?? "Please retry.",
        });
        return null;
      }
      toast({ variant: "success", title: successMsg });
      await fetchStatus();
      return json;
    } catch {
      toast({ variant: "error", title: "Network error" });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    const json = await postAction(
      {
        action: "generate",
        preset,
        range,
        seed,
        modules: selectedModules,
      },
      `Demo data generated (${preset.toUpperCase()} preset)`
    );
    if (json?.summary) {
      setLastSummary(json.summary as DemoGenerationSummary);
    }
  };

  const handleReset = async () => {
    if (
      !window.confirm(
        "Reset ALL data inside the isolated DEMO workspace (tableos-demo)? Your real restaurant records will NOT be touched."
      )
    ) {
      return;
    }
    stopSimulation();
    setSimEvents([]);
    setSimTicks(0);
    await postAction({ action: "reset" }, "Demo workspace reset cleanly");
    setLastSummary(null);
  };

  const handleScenario = async (scenario: DemoScenarioDef) => {
    await postAction(
      { action: "scenario", scenarioId: scenario.id },
      `Scenario executed: ${scenario.title}`
    );
  };

  const downloadReport = () => {
    if (!lastSummary) return;
    const blob = new Blob([JSON.stringify(lastSummary, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tableos-demo-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="h-48 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
    );
  }

  return (
    <section
      id="demo-testing"
      className="rounded-3xl border border-amber-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-zinc-900">
                Demo &amp; Testing Control Panel
              </h3>
              <Badge variant={data?.allowed ? "warning" : "neutral"}>
                {data?.allowed ? "SANDBOX ENABLED" : "DISABLED IN PROD"}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Isolated <span className="font-mono font-semibold">tableos-demo</span>{" "}
              workspace (PKR · Asia/Karachi). Never touches your real restaurant, emails, WhatsApp, or payments.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void fetchStatus()}
          disabled={loading}
          leftIcon={<RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />}
        >
          Refresh
        </Button>
      </div>

      {/* Workspace Status Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Demo Workspace
          </p>
          <p className="mt-1 text-sm font-bold text-zinc-900 truncate">
            {data?.status.exists ? data.status.workspace?.name : "Not created yet"}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Total Demo Records
          </p>
          <p className="mt-1 text-xl font-extrabold text-amber-700">
            {(data?.status.totalRecords ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Simulation Status
          </p>
          <p className="mt-1 text-sm font-bold text-zinc-900 capitalize">
            {simState} ({simTicks}/{simMaxTicks})
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Public Demo Links
          </p>
          <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-semibold text-amber-700">
            <Link href="/staff/tableos-demo" target="_blank" className="hover:underline">
              Staff Login
            </Link>
            <span>·</span>
            <Link href="/delivery/tableos-demo" target="_blank" className="hover:underline">
              Store
            </Link>
          </div>
        </div>
      </div>

      {/* Live Counts Grid */}
      {data?.status.counts && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 text-center text-xs">
          {Object.entries(data.status.counts).map(([k, v]) => (
            <div
              key={k}
              className="rounded-xl border border-zinc-100 bg-zinc-50/70 px-2 py-2"
            >
              <p className="text-[10px] font-medium capitalize text-zinc-500 truncate">
                {k}
              </p>
              <p className="font-bold text-zinc-900">{v.toLocaleString()}</p>
            </div>
          ))}
        </div>
      )}

      {/* Generator Configuration */}
      <div className="rounded-2xl border border-zinc-200 bg-[#fcfaf7] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-700">
            <Database className="h-3.5 w-3.5 text-amber-600" />
            Demo Data Generator
          </p>
          <div className="flex flex-wrap gap-2">
            {(["small", "medium", "large"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={cn(
                  "rounded-lg border px-3 py-1 text-xs font-semibold capitalize cursor-pointer",
                  preset === p
                    ? "border-amber-600 bg-amber-600 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-zinc-600">
              Historical Date Range
            </label>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as HistoricalRangeKey)}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days (Default)</option>
              <option value="180d">Last 6 Months</option>
              <option value="365d">Last 12 Months</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-zinc-600">
              Reproducible Random Seed
            </label>
            <input
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {data?.modules.map((mod) => {
            const active = selectedModules.includes(mod.id);
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() =>
                  setSelectedModules((prev) =>
                    active ? prev.filter((x) => x !== mod.id) : [...prev, mod.id]
                  )
                }
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                  active
                    ? "border-amber-400 bg-amber-50 text-amber-900"
                    : "border-zinc-200 bg-white text-zinc-400"
                )}
              >
                {mod.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !data?.allowed}
            onClick={() =>
              void postAction({ action: "create" }, "Demo workspace ready")
            }
          >
            Create Demo Workspace
          </Button>
          <Button
            size="sm"
            variant="secondary"
            isLoading={busy}
            disabled={!data?.allowed}
            onClick={() => void handleGenerate()}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            Generate Demo Data
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !data?.allowed || !data?.status.exists}
            onClick={() => void handleReset()}
            leftIcon={<RotateCcw className="h-3.5 w-3.5 text-rose-500" />}
            className="text-rose-600 border-rose-200 hover:bg-rose-50"
          >
            Reset Demo Data
          </Button>
          {lastSummary && (
            <Button
              size="sm"
              variant="outline"
              onClick={downloadReport}
              leftIcon={<Download className="h-3.5 w-3.5" />}
            >
              Download Report
            </Button>
          )}
        </div>
      </div>

      {/* Live Restaurant Simulation */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-700">
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              Live Restaurant Simulation
            </p>
            <p className="text-[11px] text-zinc-500">
              Browser-driven (Vercel-safe) simulation — auto-stops after {simMaxTicks} events.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={simIntervalMs}
              onChange={(e) => setSimIntervalMs(Number(e.target.value))}
              className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs"
            >
              {SPEED_OPTIONS.map((opt) => (
                <option key={opt.ms} value={opt.ms}>
                  {opt.label}
                </option>
              ))}
            </select>
            {simState !== "running" ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={!data?.allowed}
                onClick={() => setSimState("running")}
                leftIcon={<Play className="h-3.5 w-3.5" />}
              >
                {simState === "paused" ? "Resume" : "Start"}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSimState("paused")}
                leftIcon={<Pause className="h-3.5 w-3.5" />}
              >
                Pause
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={simState === "stopped"}
              onClick={stopSimulation}
              leftIcon={<Square className="h-3.5 w-3.5" />}
            >
              Stop
            </Button>
          </div>
        </div>

        {simEvents.length > 0 && (
          <div className="max-h-40 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 text-xs">
            {simEvents.map((ev, i) => (
              <div key={`${ev.timestamp}-${i}`} className="flex items-center justify-between gap-2 py-2">
                <span className="text-zinc-800">{ev.summary}</span>
                <span className="text-[10px] text-zinc-400 shrink-0">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* One-Click Testing Scenarios */}
      <div className="space-y-2.5">
        <p className="text-xs font-bold uppercase tracking-wider text-zinc-700">
          One-Click Testing Scenarios
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {data?.scenarios.map((sc) => (
            <div
              key={sc.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-3.5 text-xs space-y-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-zinc-900">{sc.title}</p>
                  <Badge variant="neutral" className="text-[10px]">
                    {sc.category}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {sc.description}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || !data?.allowed}
                  onClick={() => void handleScenario(sc)}
                >
                  Trigger
                </Button>
                <Link
                  href={sc.verifyPath}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline"
                >
                  Verify
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
