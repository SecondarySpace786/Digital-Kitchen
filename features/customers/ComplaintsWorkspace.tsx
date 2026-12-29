"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { useToast } from "@/components/ui/ToastProvider";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import {
  COMPLAINT_CATEGORY_GROUPS,
  COMPLAINT_PRIORITIES,
  COMPLAINT_WORKFLOW_STATUSES,
  RECOVERY_ACTIONS,
  type ComplaintPriority,
  type ComplaintSource,
  type ComplaintV2Payload,
  type ComplaintWorkflowStatus,
  type RecoveryActionType,
  type RecurringDishIssue,
} from "@/lib/cx/complaints";
import { SERVICE_ATTENTION_META, type ServiceAttentionState } from "@/lib/cx/recognition";

interface ComplaintRow extends ComplaintV2Payload {
  id: string;
  tableNumber: string;
  zone: string;
  handledByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  escalation: "NONE" | "SUPERVISOR" | "MANAGER" | "OWNER";
}

interface Kpis {
  total: number;
  open: number;
  critical: number;
  overdue: number;
  resolved: number;
  complaintRatePer100Orders: number;
  totalCompensationCost: number;
}

type TabKey =
  | "overview"
  | "all"
  | "returning"
  | "followups"
  | "recovery"
  | "analytics";

const TABS: Array<{ id: TabKey; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "all", label: "All Complaints" },
  { id: "returning", label: "Returning Customers" },
  { id: "followups", label: "Follow-ups" },
  { id: "recovery", label: "Service Recovery" },
  { id: "analytics", label: "Analytics" },
];

const PRIORITY_STYLE: Record<ComplaintPriority, string> = {
  LOW: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
  HIGH: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300",
  CRITICAL: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300",
};

const ALL_CATEGORIES = COMPLAINT_CATEGORY_GROUPS.flatMap((g) => g.items);

export function ComplaintsWorkspace({ currency }: { currency: string }) {
  const { toast } = useToast();
  const [tab, setTab] = useState<TabKey>("overview");
  const [days, setDays] = useState(90);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [complaints, setComplaints] = useState<ComplaintRow[]>([]);
  const [recurringDishes, setRecurringDishes] = useState<RecurringDishIssue[]>([]);
  const [kpis, setKpis] = useState<Kpis>({
    total: 0,
    open: 0,
    critical: 0,
    overdue: 0,
    resolved: 0,
    complaintRatePer100Orders: 0,
    totalCompensationCost: 0,
  });
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<ComplaintRow | null>(null);

  // Add complaint form
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES[0]);
  const [priority, setPriority] = useState<ComplaintPriority>("MEDIUM");
  const [source, setSource] = useState<ComplaintSource>("IN_PERSON");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [dishName, setDishName] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [description, setDescription] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Recovery form inside detail modal
  const [recoveryType, setRecoveryType] = useState<RecoveryActionType>("APOLOGY");
  const [recoveryReason, setRecoveryReason] = useState("");
  const [recoveryValue, setRecoveryValue] = useState("0");

  // Returning customer recognition lookup
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupResult, setLookupResult] = useState<{
    match: { confidence: string; reason: string; requiresVerification: boolean; customer: { name: string | null; phone: string | null; email: string | null; totalVisits: number } | null };
    attentionState: ServiceAttentionState;
    complaints: Array<{ reference: string; title: string; category: string; status: string; priority: string }>;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/cx/complaints?days=${days}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setComplaints(data.complaints ?? []);
        setRecurringDishes(data.recurringDishes ?? []);
        if (data.kpis) setKpis(data.kpis);
      }
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveData(TOPICS.floor, load);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && c.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        c.reference.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.customerName ?? "").toLowerCase().includes(q) ||
        (c.dishName ?? "").toLowerCase().includes(q)
      );
    });
  }, [complaints, search, statusFilter, priorityFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/cx/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          priority,
          source,
          customerName: customerName || null,
          customerPhone: customerPhone || null,
          dishName: dishName || null,
          orderNumber: orderNumber || null,
          description,
          internalNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to register complaint");
      toast({ variant: "success", title: `Complaint ${data.reference} registered` });
      setAddOpen(false);
      setTitle("");
      setDescription("");
      setInternalNotes("");
      setCustomerName("");
      setCustomerPhone("");
      setDishName("");
      setOrderNumber("");
      await load();
    } catch (err) {
      toast({ variant: "error", title: err instanceof Error ? err.message : "Error" });
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (id: string, status: ComplaintWorkflowStatus) => {
    const res = await fetch("/api/cx/complaints", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not update status" });
      return;
    }
    toast({ variant: "success", title: `Status updated to ${status.replace(/_/g, " ")}` });
    await load();
    setSelected((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
  };

  const submitRecovery = async () => {
    if (!selected || !recoveryReason.trim()) return;
    const res = await fetch("/api/cx/complaints", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        addRecovery: {
          actionType: recoveryType,
          reason: recoveryReason.trim(),
          financialValue: Math.max(0, Number(recoveryValue) || 0),
          approvalStatus: "APPROVED",
        },
      }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not log service recovery" });
      return;
    }
    toast({ variant: "success", title: "Service recovery recorded" });
    setRecoveryReason("");
    setRecoveryValue("0");
    setSelected(null);
    await load();
  };

  const runRecognition = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/cx/recognition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: lookupPhone || undefined,
        email: lookupEmail || undefined,
        isVerifiedIdentity: true,
      }),
    });
    if (res.ok) setLookupResult(await res.json());
  };

  const exportCsv = () => {
    const header = ["Reference", "Title", "Category", "Priority", "Status", "Customer", "Dish", "Created"];
    const rows = filtered.map((c) => [
      c.reference,
      `"${c.title.replace(/"/g, '""')}"`,
      `"${c.category}"`,
      c.priority,
      c.status,
      `"${c.customerName ?? "Guest"}"`,
      `"${c.dishName ?? ""}"`,
      c.createdAt,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `complaints-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const allFollowUps = complaints.flatMap((c) =>
    c.followUps.map((f) => ({ ...f, reference: c.reference, customerName: c.customerName }))
  );
  const allRecoveries = complaints.flatMap((c) =>
    c.recoveries.map((r) => ({ ...r, reference: c.reference, customerName: c.customerName }))
  );

  return (
    <div className="space-y-5">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Complaints &amp; Service Recovery
          </h1>
          <p className="text-xs text-zinc-500">
            Internal-only tracking, returning customer recognition, escalations, and recovery analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value={1}>Today</option>
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Complaint
          </Button>
        </div>
      </div>

      {/* Tabs */}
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
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* KPI Row (Overview & Analytics) */}
      {(tab === "overview" || tab === "analytics") && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Total Complaints", value: String(kpis.total), icon: Flag },
            { label: "Open", value: String(kpis.open), icon: Clock },
            { label: "Critical", value: String(kpis.critical), icon: ShieldAlert },
            { label: "Overdue Escalated", value: String(kpis.overdue), icon: AlertTriangle },
            { label: "Resolved", value: String(kpis.resolved), icon: CheckCircle2 },
            { label: "Compensation", value: formatCurrency(kpis.totalCompensationCost, currency), icon: Wallet },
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
      )}

      {/* Overview Tab */}
      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Recurring Dish Issues
            </h3>
            {recurringDishes.length === 0 ? (
              <p className="text-xs text-zinc-500">No recurring dish complaint clusters detected above threshold.</p>
            ) : (
              <div className="space-y-2">
                {recurringDishes.map((d) => (
                  <div key={d.dishName} className="flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/40 px-3 py-2 text-xs dark:border-amber-900 dark:bg-amber-950/20">
                    <div>
                      <p className="font-bold text-zinc-900 dark:text-zinc-100">{d.dishName}</p>
                      <p className="text-[11px] text-zinc-500">
                        {d.topCategories.map((tc) => `${tc.category}: ${tc.count}`).join(" · ")}
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      {d.count}x
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
              <Flag className="h-4 w-4 text-amber-500" /> Recent Complaints
            </h3>
            <div className="space-y-2">
              {complaints.slice(0, 5).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected(c)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-zinc-100 p-2.5 text-left text-xs hover:border-amber-300 dark:border-zinc-800"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                      {c.reference} · {c.title}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {c.customerName ?? "Guest"} · {c.category}
                    </p>
                  </div>
                  <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold", PRIORITY_STYLE[c.priority])}>
                    {c.priority}
                  </span>
                </button>
              ))}
              {complaints.length === 0 && (
                <p className="text-xs text-zinc-500">No complaints recorded in this date range.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* All Complaints Tab */}
      {tab === "all" && (
        <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap gap-2">
            <label className="relative flex-1 min-w-48">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reference, dish, customer..."
                className="h-9 w-full rounded-xl border border-zinc-200 pl-8 pr-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
              />
            </label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
              <option value="ALL">All Statuses</option>
              {COMPLAINT_WORKFLOW_STATUSES.map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
              ))}
            </select>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
              <option value="ALL">All Priorities</option>
              {COMPLAINT_PRIORITIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-100 text-[11px] uppercase text-zinc-500 dark:border-zinc-800">
                  <th className="py-2 pr-3">Ref</th>
                  <th className="py-2 pr-3">Issue</th>
                  <th className="py-2 pr-3">Guest</th>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filtered.map((c) => (
                  <tr key={c.id} onClick={() => setSelected(c)} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                    <td className="py-2.5 pr-3 font-mono font-semibold">{c.reference}</td>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">{c.title}</p>
                      <p className="text-[11px] text-zinc-500">{c.category}{c.dishName ? ` · ${c.dishName}` : ""}</p>
                    </td>
                    <td className="py-2.5 pr-3">{c.customerName ?? "Anonymous Guest"}</td>
                    <td className="py-2.5 pr-3">
                      <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", PRIORITY_STYLE[c.priority])}>
                        {c.priority}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-medium">
                      {c.status.replace(/_/g, " ")}
                      {c.escalation !== "NONE" && (
                        <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                          {c.escalation}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-zinc-500"><TimeAgo date={c.createdAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="py-6 text-center text-xs text-zinc-500">No complaints match your filters.</p>
            )}
          </div>
        </div>
      )}

      {/* Returning Customers Recognition Tab */}
      {tab === "returning" && (
        <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
              <UserCheck className="h-4 w-4 text-amber-500" /> Smart Customer Recognition Lookup
            </h3>
            <p className="text-xs text-zinc-500">
              Internal-only tool. Normalizes Pakistani (+92 / 03xx / 0092) &amp; international numbers and refuses name-only matches.
            </p>
          </div>
          <form onSubmit={runRecognition} className="flex flex-wrap gap-2">
            <input value={lookupPhone} onChange={(e) => setLookupPhone(e.target.value)} placeholder="Phone (e.g. 03001234567)" className="h-9 flex-1 min-w-44 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
            <input value={lookupEmail} onChange={(e) => setLookupEmail(e.target.value)} placeholder="Email (optional)" className="h-9 flex-1 min-w-44 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
            <Button type="submit" size="sm">Check Service History</Button>
          </form>

          {lookupResult && (
            <div className="space-y-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Confidence: <strong>{lookupResult.match.confidence}</strong> — {lookupResult.match.reason}
                </span>
                <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-bold", SERVICE_ATTENTION_META[lookupResult.attentionState].badgeClass)}>
                  {SERVICE_ATTENTION_META[lookupResult.attentionState].label}
                </span>
              </div>
              <p className="text-xs text-zinc-500">{SERVICE_ATTENTION_META[lookupResult.attentionState].guidance}</p>
              {lookupResult.complaints.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {lookupResult.complaints.map((c) => (
                    <div key={c.reference} className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-800">
                      <span><strong>{c.reference}</strong> · {c.title} ({c.category})</span>
                      <span className="font-semibold">{c.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Follow-ups Tab */}
      {tab === "followups" && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="mb-3 text-sm font-bold text-zinc-900 dark:text-zinc-100">Scheduled Follow-ups ({allFollowUps.length})</h3>
          {allFollowUps.length === 0 ? (
            <p className="text-xs text-zinc-500">No follow-ups scheduled yet.</p>
          ) : (
            <div className="space-y-2">
              {allFollowUps.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-xl border border-zinc-100 p-3 text-xs dark:border-zinc-800">
                  <div>
                    <p className="font-semibold">{f.reference} · {f.customerName ?? "Guest"}</p>
                    <p className="text-[11px] text-zinc-500">{f.note || "Scheduled check-in"}</p>
                  </div>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold", f.completed ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>
                    {f.completed ? f.outcome ?? "Completed" : "Pending"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Service Recovery Tab */}
      {tab === "recovery" && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <Sparkles className="h-4 w-4 text-amber-500" /> Service Recovery Actions ({allRecoveries.length})
          </h3>
          {allRecoveries.length === 0 ? (
            <p className="text-xs text-zinc-500">Open a complaint to record an approved recovery action.</p>
          ) : (
            <div className="space-y-2">
              {allRecoveries.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-xl border border-zinc-100 p-3 text-xs dark:border-zinc-800">
                  <div>
                    <p className="font-semibold">{r.reference} · {r.actionType.replace(/_/g, " ")}</p>
                    <p className="text-[11px] text-zinc-500">{r.reason}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{formatCurrency(r.financialValue, currency)}</p>
                    <p className="text-[10px] text-emerald-600">{r.approvalStatus}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Analytics Tab */}
      {tab === "analytics" && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <BarChart3 className="h-4 w-4 text-amber-500" /> Complaint Rate &amp; Recovery Metrics
          </h3>
          <p className="text-xs text-zinc-500">
            Complaint rate: <strong>{kpis.complaintRatePer100Orders}</strong> per 100 eligible orders · Total approved compensation: <strong>{formatCurrency(kpis.totalCompensationCost, currency)}</strong>.
          </p>
        </div>
      )}

      {/* Add Complaint Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Register Complaint (Internal)">
        <form onSubmit={handleCreate} className="space-y-3">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Short title (e.g. Cold burger served)" className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
          <div className="grid gap-2 sm:grid-cols-3">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900">
              {ALL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value as ComplaintPriority)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900">
              {COMPLAINT_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={source} onChange={(e) => setSource(e.target.value as ComplaintSource)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900">
              {["IN_PERSON", "PHONE", "WHATSAPP", "EMAIL", "DELIVERY", "POS", "GUEST_REVIEW", "QR_FORM", "MANAGER_OBSERVATION", "OTHER"].map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
              ))}
            </select>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name (optional)" className="h-9 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
            <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Phone (0300...)" className="h-9 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={dishName} onChange={(e) => setDishName(e.target.value)} placeholder="Related dish (optional)" className="h-9 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
            <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="Order # (optional)" className="h-9 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
          </div>
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Detailed description of the issue..." className="w-full rounded-xl border border-zinc-200 p-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
          <textarea rows={2} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} placeholder="Confidential internal staff note (never shown to customer)..." className="w-full rounded-xl border border-amber-200 bg-amber-50/40 p-2.5 text-xs dark:border-amber-900 dark:bg-amber-950/20" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={submitting}>Register Complaint</Button>
          </div>
        </form>
      </Modal>

      {/* Detail & Recovery Modal */}
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `${selected.reference} — ${selected.title}` : ""}>
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <span className={cn("rounded-full border px-2.5 py-0.5 font-bold", PRIORITY_STYLE[selected.priority])}>
                {selected.priority}
              </span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-medium dark:bg-zinc-800">{selected.category}</span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-medium dark:bg-zinc-800">Table {selected.tableNumber}</span>
            </div>
            <p className="text-sm text-zinc-800 dark:text-zinc-200">{selected.description}</p>
            {selected.internalNotes && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                <strong>Internal Note (Staff Only):</strong> {selected.internalNotes}
              </div>
            )}
            <div className="space-y-1.5">
              <p className="font-semibold text-zinc-700 dark:text-zinc-300">Update Workflow Status</p>
              <div className="flex flex-wrap gap-1.5">
                {COMPLAINT_WORKFLOW_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void updateStatus(selected.id, s)}
                    className={cn(
                      "cursor-pointer rounded-lg border px-2 py-1 text-[10px] font-semibold",
                      selected.status === s
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
                    )}
                  >
                    {s.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <p className="font-semibold text-zinc-700 dark:text-zinc-300">Add Service Recovery Action</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <select value={recoveryType} onChange={(e) => setRecoveryType(e.target.value as RecoveryActionType)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900">
                  {RECOVERY_ACTIONS.map((a) => <option key={a.type} value={a.type}>{a.label}</option>)}
                </select>
                <input type="number" min="0" value={recoveryValue} onChange={(e) => setRecoveryValue(e.target.value)} placeholder={`Value (${currency})`} className="h-9 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
              </div>
              <input value={recoveryReason} onChange={(e) => setRecoveryReason(e.target.value)} placeholder="Reason / approval note..." className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900" />
              <Button size="sm" onClick={() => void submitRecovery()}>Record Approved Recovery</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
