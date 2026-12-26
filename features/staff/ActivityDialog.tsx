"use client";

import React, { useEffect, useState } from "react";
import { Clock, DollarSign, ShoppingBag, Utensils } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { ROLE_LABELS } from "@/lib/rbac";
import { formatRelativeTime } from "@/lib/utils";
import type { StaffMember } from "@/services/staff.service";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";

interface Performance {
  currency: string;
  metrics: {
    ordersHandled: number;
    tablesServed: number;
    totalRevenueHandled: number;
    avgOrderValue: number;
    totalShifts: number;
    totalShiftHours: number;
  };
  recentLogs: Array<{ id: string; action: string; entityType: string; createdAt: string }>;
}

/** Attendance totals, order handling and recent activity for one employee. */
export function ActivityDialog({ member, onClose }: { member: StaffMember; onClose: () => void }) {
  const { toast } = useToast();
  const [perfData, setPerfData] = useState<Performance | null>(null);

  useEffect(() => {
    const request = new AbortController();
    fetch(`/api/staff/${member.id}/performance`, { signal: request.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message);
        setPerfData(data);
      })
      .catch((error: Error) => {
        if (!request.signal.aborted) toast({ variant: "error", title: "Could not load activity", description: error.message });
      });
    return () => request.abort();
  }, [member.id, toast]);

  return (
    <Modal open size="lg" onClose={onClose} title={`Attendance and activity · ${member.name}`} description={ROLE_LABELS[member.role]}>
        {!perfData ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-20 skeleton rounded-2xl bg-zinc-100"
              />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  <ShoppingBag className="h-3.5 w-3.5 text-amber-600" />
                  Orders Handled
                </div>
                <p className="mt-1.5 text-2xl font-bold text-zinc-900">
                  <AnimatedCounter value={perfData.metrics.ordersHandled} />
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  <Utensils className="h-3.5 w-3.5 text-emerald-600" />
                  Tables Served
                </div>
                <p className="mt-1.5 text-2xl font-bold text-zinc-900">
                  <AnimatedCounter value={perfData.metrics.tablesServed} />
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 col-span-2 sm:col-span-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  <DollarSign className="h-3.5 w-3.5 text-indigo-600" />
                  Revenue Handled
                </div>
                <p className="mt-1.5 text-xl font-bold text-zinc-900">
                  {perfData.currency}{" "}
                  {perfData.metrics.totalRevenueHandled.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-white p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  Avg Order Value
                </p>
                <p className="mt-1 text-lg font-bold text-zinc-900">
                  {perfData.currency}{" "}
                  {perfData.metrics.avgOrderValue.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 col-span-1 sm:col-span-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  <Clock className="h-3.5 w-3.5 text-zinc-500" />
                  Shifts &amp; Hours Logged
                </div>
                <p className="mt-1 text-lg font-bold text-zinc-900">
                  {perfData.metrics.totalShifts} shifts ·{" "}
                  {perfData.metrics.totalShiftHours} hrs
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-600 mb-2.5">
                Recent Staff Activity
              </p>
              {perfData.recentLogs.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  No recent logged actions for this staff member yet.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-zinc-100">
                  {perfData.recentLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <span className="font-medium text-zinc-800">
                        {log.action.replace(/_/g, " ")}{" "}
                        <span className="text-zinc-400">({log.entityType})</span>
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {formatRelativeTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
    </Modal>
  );
}
