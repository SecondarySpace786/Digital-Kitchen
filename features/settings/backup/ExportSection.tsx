"use client";

import { useSecretMatch } from "@/components/ui/useSecretMatch";
import { cn } from "@/lib/utils";
import React, { useState } from "react";
import { Download, FileArchive, FileJson, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { downloadBackup, downloadOrdersCsv, requestWithProgress } from "./api";
import { Check, Field, fieldClass, Notice, Section } from "./parts";
import type { CreatedBackup, RunOperation } from "./types";

export function ExportSection({ run, canStore }: { run: RunOperation; canStore: boolean }) {
  const { toast } = useToast();
  const [protect, setProtect] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [csvLoading, setCsvLoading] = useState(false);
  const match = useSecretMatch(password, confirm);

  const passwordProblem = !protect
    ? null
    : password.length < 8
      ? "Use a backup password of at least 8 characters."
      : password !== confirm
        ? "The passwords do not match."
        : null;

  const exportBlocked = protect && (password.length < 8 || !match.matches);

  const exportBackup = (format: "zip" | "json") => {
    if (passwordProblem) {
      toast({ variant: "error", title: passwordProblem });
      return;
    }
    void run("Creating backup", async (onProgress) => {
      const backup = await requestWithProgress<CreatedBackup>("", { format, includeFiles: format === "zip" }, onProgress);
      await downloadBackup(backup.id, protect ? password : undefined);
      return (
        <>
          <Notice tone={backup.status === "ok" ? "success" : "warning"}>
            <p className="font-semibold">
              {backup.status === "ok" ? "Backup completed and verified" : "Backup is INCOMPLETE"}
            </p>
            <p>
              {backup.records} records and {backup.files} files.
              {format === "json" && " Images are not inside a data-only backup."}
            </p>
          </Notice>
          {backup.missingAssets.length > 0 && (
            <Notice tone="warning">
              <p className="font-semibold">{backup.missingAssets.length} file(s) could not be read:</p>
              <ul className="list-decimal pl-4">
                {backup.missingAssets.slice(0, 10).map((m) => (
                  <li key={m.url} className="break-all">{m.url} ({m.reason})</li>
                ))}
              </ul>
            </Notice>
          )}
        </>
      );
    });
  };

  const exportCsv = async () => {
    setCsvLoading(true);
    try {
      await downloadOrdersCsv();
    } catch (error) {
      toast({ variant: "error", title: "Download failed", description: (error as Error).message });
    } finally {
      setCsvLoading(false);
    }
  };

  return (
    <Section title="Export" icon={<Download className="h-4 w-4" />} defaultOpen>
      <Check label="Password-protect the downloaded file (recommended)" checked={protect} onChange={setProtect} />
      {protect ? (
        <>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Field label="Backup password">
              <input type="password" autoComplete="new-password" className={fieldClass} value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <div>
              <Field label="Repeat password">
                <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} {...match.inputProps} className={cn(fieldClass, match.inputProps.className)} />
              </Field>
              {match.message}
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">
            Required to restore into another account. It cannot be reset, so store it safely.
          </p>
        </>
      ) : (
        <div className="mt-2">
          <Notice tone="warning">
            An unprotected file is readable by anyone who has it, and restores only into this same restaurant.
          </Notice>
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Button className="w-full" size="sm" disabled={!canStore || exportBlocked} onClick={() => exportBackup("zip")}>
          <FileArchive className="h-4 w-4" /> Complete (.zip)
        </Button>
        <Button className="w-full" size="sm" variant="outline" disabled={!canStore || exportBlocked} onClick={() => exportBackup("json")}>
          <FileJson className="h-4 w-4" /> Data only (.json)
        </Button>
        <Button className="w-full" size="sm" variant="outline" isLoading={csvLoading} onClick={() => void exportCsv()}>
          <FileSpreadsheet className="h-4 w-4" /> Orders (.csv)
        </Button>
      </div>
    </Section>
  );
}
