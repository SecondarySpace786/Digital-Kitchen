"use client";

import { AnimatedList } from "@/components/motion/AnimatedList";
import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Download, History, RotateCcw, SearchCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { downloadBackup, formatBytes, formatDate, requestJson } from "./api";
import { Field, fieldClass, Section } from "./parts";
import type { BackupEntry } from "./types";

const PAGE = 8;
const STATUS = {
  ok: ["Completed", "text-emerald-600"],
  partial: ["Incomplete", "text-amber-600"],
  failed: ["Failed", "text-rose-600"],
} as const;
const KINDS = { manual: "Manual", automatic: "Automatic", safety: "Safety" };

export function HistorySection({
  history,
  onRestore,
  onChanged,
}: {
  history: BackupEntry[];
  onRestore: (backup: BackupEntry) => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [deleting, setDeleting] = useState<BackupEntry | null>(null);
  const [downloading, setDownloading] = useState<BackupEntry | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const filtered = history.filter((entry) => {
    const day = entry.createdAt.slice(0, 10);
    const text = `${formatDate(entry.createdAt)} ${KINDS[entry.kind]} ${entry.format} ${STATUS[entry.status][0]}`;
    return (
      (!kind || entry.kind === kind) &&
      (!from || day >= from) &&
      (!to || day <= to) &&
      text.toLowerCase().includes(search.toLowerCase())
    );
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);

  const act = async (work: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try {
      await work();
      setDeleting(null);
      setDownloading(null);
      setPassword("");
      onChanged();
    } catch (error) {
      toast({ variant: "error", title, description: (error as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const action = "cursor-pointer rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900";

  return (
    <Section title={`Backup History (${history.length})`} icon={<History className="h-4 w-4" />}>
      <div className="grid gap-2 sm:grid-cols-4">
        <Field label="Search">
          <input className={fieldClass} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="zip, failed…" />
        </Field>
        <Field label="Type">
          <select className={fieldClass} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All</option>
            {Object.entries(KINDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <Field label="From">
          <input type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>

      {filtered.length === 0 ? (
        <p className="mt-3 text-xs text-zinc-500">No backups to show.</p>
      ) : (
        <AnimatedList as="ul" className="motion-stagger mt-3 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
          {filtered.slice(current * PAGE, (current + 1) * PAGE).map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs">
              <span className="min-w-[9rem] flex-1 font-semibold text-zinc-800">{formatDate(entry.createdAt)}</span>
              <span className="text-zinc-500">{KINDS[entry.kind]} · {entry.format.toUpperCase()} · {formatBytes(entry.size)}</span>
              <span className={`w-20 font-semibold ${STATUS[entry.status][1]}`}>{STATUS[entry.status][0]}</span>
              <span className="flex gap-0.5">
                {entry.status !== "failed" && (
                  <>
                    <button type="button" className={action} title="Download" aria-label="Download" onClick={() => setDownloading(entry)}>
                      <Download className="h-4 w-4" />
                    </button>
                    <button type="button" className={action} title="Validate and preview" aria-label="Validate and preview" onClick={() => onRestore(entry)}>
                      <SearchCheck className="h-4 w-4" />
                    </button>
                    <button type="button" className={action} title="Restore" aria-label="Restore" onClick={() => onRestore(entry)}>
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button type="button" className={action} title="Delete" aria-label="Delete" onClick={() => setDeleting(entry)}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </AnimatedList>
      )}

      {pages > 1 && (
        <div className="mt-2 flex items-center justify-end gap-2 text-xs text-zinc-500">
          <button type="button" className={action} aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          Page {current + 1} of {pages}
          <button type="button" className={action} aria-label="Next page" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <Modal
        open={Boolean(downloading)}
        onClose={() => setDownloading(null)}
        size="sm"
        title="Download backup"
        description="Set a password to protect the file. It is required to restore into another account."
        footer={
          <Button
            size="sm"
            isLoading={busy}
            disabled={password.length > 0 && password.length < 8}
            onClick={() => void act(() => downloadBackup(downloading!.id, password), "Download failed")}
          >
            <Download className="h-4 w-4" /> {password ? "Download protected" : "Download unprotected"}
          </Button>
        }
      >
        <Field label="Backup password (8+ characters, optional)">
          <input type="password" autoComplete="new-password" className={fieldClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        size="sm"
        title="Delete this backup?"
        description="The stored file is removed permanently."
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button size="sm" variant="danger" isLoading={busy} onClick={() => void act(() => requestJson(`/history/${deleting!.id}`, "DELETE"), "Delete failed")}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-zinc-600">{deleting && formatDate(deleting.createdAt)}</p>
      </Modal>
    </Section>
  );
}
