"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { PRICES_CHECKED } from "@/lib/marketing/pricing";
import { marketingApi } from "./api";
import { card, input } from "./fields";

interface Totals {
  images: number;
  captions: number;
  successful: number;
  failed: number;
  costUsd: number;
}
interface Limits {
  dailyImageLimit: number;
  dailyTextLimit: number;
  monthlySpendLimitUsd: number;
}
interface Usage {
  today: Totals;
  month: Totals;
  limits: Limits;
  history: Array<{
    id: string; kind: string; status: string; model: string; errorCode: string | null;
    simulated: boolean; createdByName: string | null; createdAt: string; costUsd: number | null;
  }>;
}

const money = (value: number) => `$${value.toFixed(value && value < 1 ? 4 : 2)}`;
const LIMITS = [
  ["dailyImageLimit", "Images per day"],
  ["dailyTextLimit", "Text requests per day"],
  ["monthlySpendLimitUsd", "Estimated spend per month (USD)"],
] as const;

export function UsagePanel() {
  const { toast } = useToast();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    marketingApi<Usage>("usage")
      .then((value) => {
        setUsage(value);
        setLimits(value.limits);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert" className="text-xs text-rose-600">{error}</p>;
  if (!usage || !limits) return <div className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-white" />;

  const save = () =>
    marketingApi("usage", limits, "PUT").then(
      () => toast({ variant: "success", title: "Limits saved" }),
      (e: Error) => toast({ variant: "error", title: "Limits not saved", description: e.message }),
    );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-zinc-900">Gemini Usage</h2>
        <p className="text-xs text-zinc-500">
          Costs are estimates from Google&apos;s list prices ({PRICES_CHECKED}), not a bill. Google AI Studio has the real charges.
        </p>
      </div>
      {(["today", "month"] as const).map((period) => (
        <div key={period} className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {([
            ["Images", usage[period].images],
            ["Text requests", usage[period].captions],
            ["Successful", usage[period].successful],
            ["Failed", usage[period].failed],
            ["Est. cost", money(usage[period].costUsd)],
          ] as const).map(([title, value]) => (
            <div key={title} className={card}>
              <p className="text-[11px] text-zinc-500">{title} · {period === "today" ? "today" : "this month"}</p>
              <p className="text-lg font-bold text-zinc-900">{value}</p>
            </div>
          ))}
        </div>
      ))}

      <div className={`${card} space-y-2 text-xs`}>
        <p className="font-bold text-zinc-900">App limits</p>
        <p className="text-zinc-500">Set by you for this restaurant. Google&apos;s own quotas apply separately.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {LIMITS.map(([key, title]) => (
            <label key={key} className="space-y-1">
              <span className="text-zinc-700">{title}</span>
              <input type="number" min={0} value={limits[key]} onChange={(e) => setLimits({ ...limits, [key]: Number(e.target.value) })} className={input} />
            </label>
          ))}
        </div>
        <Button size="sm" onClick={() => void save()}>Save limits</Button>
      </div>

      <div className={`${card} overflow-x-auto text-xs`}>
        <table className="w-full min-w-[36rem] text-left">
          <thead className="text-zinc-500">
            <tr>{["When", "Request", "Model", "Result", "Est. cost", "By"].map((h) => <th key={h} className="py-1.5 pr-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 text-zinc-700">
            {usage.history.map((row) => (
              <tr key={row.id}>
                <td className="py-1.5 pr-3">{new Date(row.createdAt).toLocaleString()}</td>
                <td className="pr-3">{row.kind.replace("_", " ")} {row.simulated && <Badge variant="warning">simulated</Badge>}</td>
                <td className="pr-3">{row.model}</td>
                <td className="pr-3">
                  <Badge variant={row.status === "SUCCESS" ? "success" : row.status === "FAILED" ? "danger" : "info"}>
                    {row.status === "FAILED" ? row.errorCode ?? "FAILED" : row.status}
                  </Badge>
                </td>
                <td className="pr-3">{row.costUsd === null ? "unknown" : money(row.costUsd)}</td>
                <td>{row.createdByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!usage.history.length && <p className="py-4 text-center text-zinc-500">No Gemini requests yet.</p>}
      </div>
    </div>
  );
}
