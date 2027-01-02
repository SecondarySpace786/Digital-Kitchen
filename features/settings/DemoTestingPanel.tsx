"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Building2, Download, FlaskConical, LogIn, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { demoAction, generate, generateBranches, loadDemo, switchSession, type DemoOverview } from "@/features/demo/api";
import { GeneratorCard, type GenerateOptions } from "@/features/demo/GeneratorCard";
import { SimulationCard } from "@/features/demo/SimulationCard";
import { saveBlob, type ProgressState } from "@/features/settings/backup/api";

const ROLES = ["OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER", "RECEPTIONIST", "RIDER", "CLEANING", "ACCOUNTANT"];
const titleOf = (value: string) => value[0] + value.slice(1).toLowerCase();

interface Confirm {
  title: string;
  body: string;
  label: string;
  run: () => Promise<unknown>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-zinc-100 pt-5">
      <h4 className="text-sm font-bold text-zinc-900">{title}</h4>
      {children}
    </section>
  );
}

export function DemoTestingPanel() {
  const { toast } = useToast();
  const [data, setData] = useState<DemoOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await loadDemo());
      setError(null);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once from the server
    void refresh();
  }, [refresh]);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) toast({ title: done, variant: "success" });
    } catch (cause) {
      toast({ title: "Demo action failed", description: (cause as Error).message, variant: "error" });
    } finally {
      setProgress(null);
      setBusy(false);
      await refresh();
    }
  };

  const onGenerate = (options: GenerateOptions) =>
    setConfirm({
      title: "Generate demo data?",
      body: "This replaces everything in the demo workspace. Your own restaurant is not touched.",
      label: "Generate",
      run: async () => {
        const result = await generate(options, setProgress);
        toast({ title: `${result.records.toLocaleString()} records created in ${(result.ms / 1000).toFixed(1)}s`, variant: "success" });
      },
    });

  const status = data?.status;
  const history = (status?.history ?? []) as { at: string; preset: string; days: number; records: number; ms: number; seed: string }[];

  return (
    <div id="demo-testing" className="space-y-5 rounded-3xl border border-zinc-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-100 bg-amber-50 text-amber-700">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-zinc-900">
              Demo &amp; Testing
              {status && <Badge variant="warning">{data.inDemo ? "You are in the demo" : "Demo ready"}</Badge>}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">A separate practice restaurant. No real emails, WhatsApp messages or payments leave it.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} disabled={busy} onClick={() => void refresh()}>Refresh</Button>
      </div>

      {error && <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
      {!data && !error && <div className="h-32 animate-pulse rounded-2xl bg-zinc-100" aria-label="Loading demo status" />}

      {progress && (
        <div role="status" className="space-y-1.5 text-xs text-zinc-600">
          <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
            <div className="h-full bg-amber-600 transition-all" style={{ width: `${progress.total > 1 ? (progress.done / progress.total) * 100 : 5}%` }} />
          </div>
          {progress.label}
          {progress.total > 1 && ` (${progress.done.toLocaleString()} of ${progress.total.toLocaleString()})`}
        </div>
      )}

      {data && !status && (
        <div className="rounded-2xl border border-dashed border-zinc-200 p-6 text-center">
          <p className="mb-3 text-sm text-zinc-600">No demo workspace yet.</p>
          <Button variant="secondary" size="sm" isLoading={busy} onClick={() => void run(() => demoAction({ action: "create" }), "Demo workspace created")}>
            Create demo workspace
          </Button>
        </div>
      )}

      {data && status && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Workspace", status.name],
              ["Main records", status.totalRecords.toLocaleString()],
              ["Last generated", history[0] ? new Date(history[0].at).toLocaleString() : "Never"],
              ["Data range", status.from ? `${new Date(status.from).toLocaleDateString()} – ${new Date(status.to!).toLocaleDateString()}` : "Empty"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{label}</p>
                <p className="mt-1 text-sm font-bold text-zinc-900">{value}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5 lg:grid-cols-7">
            {Object.entries(status.counts).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-2">
                <p className="truncate text-[10px] text-zinc-500">{label}</p>
                <p className="text-xs font-bold text-zinc-900">{value.toLocaleString()}</p>
              </div>
            ))}
          </div>

          <Section title={data.inDemo ? "Switch role" : "Enter the demo"}>
            <div className="flex flex-wrap gap-2">
              {ROLES.map((role) => (
                <Button key={role} size="sm" variant={role === "OWNER" ? "primary" : "outline"} disabled={busy} leftIcon={<LogIn className="h-3.5 w-3.5" />} onClick={() => void run(() => switchSession({ action: "enter", role }))}>
                  {titleOf(role)}
                </Button>
              ))}
            </div>
            <p className="text-xs text-zinc-500">
              Each role is a real sign-in with that role&apos;s permissions. For two roles at once, use a second browser or a private window.
            </p>
            <p className="flex flex-wrap gap-3 text-xs font-semibold text-amber-700">
              <Link href={`/book/${status.slug}`} target="_blank" className="hover:underline">Public booking</Link>
              <Link href={`/delivery/${status.slug}`} target="_blank" className="hover:underline">Online delivery</Link>
              <Link href={`/reviews/${status.slug}`} target="_blank" className="hover:underline">Reviews</Link>
            </p>
          </Section>

          <Section title="Data">
            <GeneratorCard modules={data.modules} disabled={busy} onGenerate={onGenerate} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} leftIcon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setConfirm({ title: "Restore a clean demo?", body: "Removes all demo records and keeps the demo profile and role sign-ins.", label: "Restore clean", run: () => demoAction({ action: "reset", confirm: "RESET" }) })}>
                Reset to clean
              </Button>
              <Button size="sm" variant="ghost" disabled={busy || data.inDemo} leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirm({ title: "Delete the demo workspace?", body: "Removes the practice restaurant completely. You can create it again later.", label: "Delete demo", run: () => demoAction({ action: "delete", confirm: "DELETE" }) })}>
                Delete workspace
              </Button>
              <Button size="sm" variant="ghost" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={() => saveBlob(new Blob([JSON.stringify({ label: "DEMO DATA", ...status, messages: undefined }, null, 2)], { type: "application/json" }), "DEMO-report.json")}>
                Download report
              </Button>
            </div>
            {history.length > 0 && (
              <ul className="space-y-1 text-xs text-zinc-500">
                {history.slice(0, 5).map((entry) => (
                  <li key={entry.at}>{`${new Date(entry.at).toLocaleString()} · ${entry.preset} · ${entry.days} days · ${entry.records.toLocaleString()} records · ${(entry.ms / 1000).toFixed(1)}s · seed ${entry.seed}`}</li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Demo branches">
            <p className="text-xs text-zinc-600">
              {status.branches.length > 1
                ? status.branches.map((b) => `${b.restaurant.name} (${b.code})`).join(", ")
                : "Turns the demo into an organization: Gujrat, Lahore, Islamabad, Gujranwala and Sialkot, with a central warehouse, transfers and shared guests."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} leftIcon={<Building2 className="h-3.5 w-3.5" />} onClick={() => setConfirm({ title: "Create the demo branches?", body: "Older demo branches are replaced. The main demo restaurant keeps its records.", label: "Create branches", run: async () => {
                const result = await generateBranches(setProgress);
                toast({ title: `${result.branches} branches ready in ${(result.ms / 1000).toFixed(0)}s`, variant: "success" });
              } })}>
                {status.branches.length > 1 ? "Build the branches again" : "Create demo branches"}
              </Button>
              {status.branches.length > 1 && data.inDemo && <Link href="/dashboard/organization" className="inline-flex h-8 items-center text-xs font-semibold text-amber-700 hover:underline">Open head office</Link>}
            </div>
          </Section>

          <Section title="Live simulation">
            <SimulationCard simulation={status.simulation} disabled={busy} onStepped={refresh} onAction={(body) => void run(() => demoAction(body))} />
          </Section>

          {[...new Set(data.scenarios.map((s) => s.group))].map((group) => (
          <Section key={group} title={`Scenarios: ${group}`}>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {data.scenarios.filter((s) => s.group === group).map((scenario) => (
                <div key={scenario.id} className="flex flex-col justify-between gap-2 rounded-2xl border border-zinc-200 p-3">
                  <div>
                    <p className="text-xs font-bold text-zinc-900">{scenario.label}</p>
                    <p className="text-xs text-zinc-500">{scenario.expect}</p>
                  </div>
                  <div className="flex items-center justify-between">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => demoAction({ action: "scenario", id: scenario.id }), `${scenario.label}: done`)}>Run</Button>
                    <Link href={scenario.href} className="text-xs font-semibold text-amber-700 hover:underline">Open</Link>
                  </div>
                </div>
              ))}
            </div>
          </Section>
          ))}

          <Section title="Demo inbox">
            {status.messages.length === 0 ? (
              <p className="text-xs text-zinc-500">Emails and WhatsApp messages the demo would send appear here.</p>
            ) : (
              <ul className="max-h-64 divide-y divide-zinc-100 overflow-y-auto rounded-2xl border border-zinc-200 text-xs">
                {status.messages.map((message) => (
                  <li key={message.id} className="px-3 py-2">
                    <details>
                      <summary className="cursor-pointer text-zinc-800">{`${message.channel} to ${message.recipient}: ${message.subject}`}</summary>
                      <p className="mt-1 break-words text-zinc-500">{message.body}</p>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.title}
        description={confirm?.body}
        size="sm"
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button size="sm" variant="secondary" onClick={() => { const action = confirm!; setConfirm(null); void run(action.run); }}>{confirm?.label}</Button>
          </>
        }
      >
        <p className="text-sm text-zinc-600">This only affects the demo workspace.</p>
      </Modal>
    </div>
  );
}
