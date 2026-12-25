"use client";

import React, { useRef, useState } from "react";
import { Download, RotateCcw, SearchCheck, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { MODULES, type ModuleId } from "@/lib/backup/registry";
import type { RestoreMode } from "@/lib/backup/plan";
import { requestJson, requestWithProgress, saveBlob, uploadFile } from "./api";
import { Check, Field, fieldClass, Notice, Section } from "./parts";
import { PreviewReport } from "./PreviewReport";
import type { BackupEntry, RestorePreview, RestoreResult, RunOperation } from "./types";

const MODES: Array<{ id: RestoreMode; title: string; text: string }> = [
  { id: "merge", title: "Merge (default)", text: "Adds what is missing and keeps newer records." },
  { id: "complete", title: "Complete", text: "Replaces business records after a safety backup." },
  { id: "selective", title: "Selective", text: "Restores only the modules you pick." },
  { id: "migrate", title: "Move to this account", text: "Brings another owner's restaurant data here." },
];

export type RestoreSource = { file: File } | { backup: BackupEntry } | null;

export function RestoreSection({
  run,
  source,
  onSource,
}: {
  run: RunOperation;
  source: RestoreSource;
  onSource: (source: RestoreSource) => void;
}) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<RestoreMode>("merge");
  const [modules, setModules] = useState<ModuleId[]>([]);
  const [password, setPassword] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [confirmDestinations, setConfirmDestinations] = useState(false);
  const [keepContact, setKeepContact] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [confirmMigration, setConfirmMigration] = useState(false);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [loading, setLoading] = useState(false);
  // An uploaded file is sent once and reused for preview and restore.
  const uploaded = useRef<{ file: File; id: string } | null>(null);

  const choose = (next: RestoreSource) => {
    onSource(next);
    setPreview(null);
    setConfirmReplace(false);
    setConfirmMigration(false);
  };

  const requestBody = async () => {
    const base = {
      mode,
      modules,
      password: password || undefined,
      confirmPaymentDestinations: confirmDestinations,
      keepContactDetails: keepContact,
    };
    if (source && "backup" in source) return { ...base, backupId: source.backup.id };
    const { file } = source!;
    if (uploaded.current?.file !== file) {
      uploaded.current = { file, id: await uploadFile(file, () => {}) };
    }
    return { ...base, uploadId: uploaded.current.id };
  };

  const validate = async () => {
    setLoading(true);
    try {
      setPreview(await requestJson<RestorePreview>("/restore", "POST", { action: "preview", ...(await requestBody()) }));
    } catch (error) {
      setPreview(null);
      toast({ variant: "error", title: "Validation failed", description: (error as Error).message });
    } finally {
      setLoading(false);
    }
  };

  const restore = () =>
    run("Restoring backup", async (onProgress) => {
      const result = await requestWithProgress<RestoreResult>(
        "/restore",
        {
          action: "restore",
          ...(await requestBody()),
          accountPassword: accountPassword || undefined,
          confirmReplace,
          confirmMigration,
        },
        onProgress
      );
      uploaded.current = null;
      choose(null);
      setPassword("");
      setAccountPassword("");
      return <RestoreSummary result={result} />;
    });

  const ready =
    preview &&
    !preview.errors.length &&
    (mode !== "complete" || confirmReplace) &&
    (!preview.foreign || confirmMigration) &&
    (!preview.needsAccountPassword || accountPassword) &&
    (mode !== "selective" || modules.length > 0);

  // Any option that changes the outcome invalidates the preview.
  const changing = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPreview(null);
  };
  const selectable = MODULES.map((m) => m.id);

  return (
    <Section title="Restore & Migration" icon={<RotateCcw className="h-4 w-4" />}>
      <div id="backup-restore" className="space-y-3">
        <input
          ref={input}
          type="file"
          accept=".zip,.json,.enc"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) choose({ file });
            event.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
            <Upload className="h-4 w-4" /> Upload backup
          </Button>
          {source && (
            <span className="flex min-w-0 items-center gap-1 text-xs text-zinc-700">
              <span className="truncate">
                {"file" in source ? source.file.name : `Stored ${source.backup.format.toUpperCase()} backup`}
              </span>
              <button type="button" aria-label="Cancel restore" className="cursor-pointer text-zinc-400 hover:text-zinc-700" onClick={() => choose(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          )}
        </div>

        {source && (
          <>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">Restore mode</legend>
              {MODES.map((option) => (
                <label key={option.id} className={`cursor-pointer rounded-xl border p-3 text-xs ${mode === option.id ? "border-amber-600 ring-1 ring-amber-600" : "border-zinc-200"} bg-white`}>
                  <input type="radio" name="restore-mode" className="sr-only" checked={mode === option.id} onChange={() => changing(setMode)(option.id)} />
                  <span className="block font-bold text-zinc-900">{option.title}</span>
                  <span className="text-zinc-500">{option.text}</span>
                </label>
              ))}
            </fieldset>

            {mode === "selective" && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3">
                <Check
                  label={<strong>Select all</strong>}
                  checked={modules.length === selectable.length}
                  onChange={(on) => changing(setModules)(on ? selectable : [])}
                />
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {MODULES.map((m) => (
                    <Check
                      key={m.id}
                      label={m.label}
                      checked={modules.includes(m.id)}
                      onChange={(on) => changing(setModules)(on ? [...modules, m.id] : modules.filter((id) => id !== m.id))}
                    />
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-zinc-500">Reports are calculated from orders and payments, so they need no option of their own.</p>
              </div>
            )}

            <Field label="Backup password (if the file is protected)">
              <input type="password" autoComplete="off" className={fieldClass} value={password} onChange={(e) => changing(setPassword)(e.target.value)} />
            </Field>

            <Button size="sm" variant="outline" isLoading={loading} onClick={() => void validate()}>
              <SearchCheck className="h-4 w-4" /> Validate &amp; preview
            </Button>
          </>
        )}

        {source && preview && (
          <>
            <PreviewReport preview={preview} />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => saveBlob(new Blob([JSON.stringify(preview, null, 2)]), "backup-validation-report.json")}
            >
              <Download className="h-4 w-4" /> Download validation report
            </Button>

            {Object.keys(preview.contactDetails).length > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3 text-xs">
                <p className="mb-1 font-semibold text-zinc-800">Business contact details in this backup</p>
                {Object.entries(preview.contactDetails).map(([k, v]) => <p key={k} className="text-zinc-500">{k}: {v}</p>)}
                <div className="mt-2">
                  <Check label="Keep my current contact details instead" checked={keepContact} onChange={changing(setKeepContact)} />
                </div>
              </div>
            )}

            {preview.foreign && Object.keys(preview.paymentDestinations).length > 0 && (
              <Notice tone="warning">
                <p className="font-semibold">Payment and alert destinations from the previous owner</p>
                {Object.entries(preview.paymentDestinations).map(([k, v]) => <p key={k} className="break-all">{k}: {v}</p>)}
                <Check
                  label="I checked these belong to me. Activate them."
                  checked={confirmDestinations}
                  onChange={changing(setConfirmDestinations)}
                />
              </Notice>
            )}

            {!preview.errors.length && (
              <div className="space-y-2">
                {mode === "complete" && (
                  <Notice tone="error">
                    <p className="font-semibold">Current business records will be replaced.</p>
                    <p>Anything added after this backup is removed. A verified safety backup is made first. Accounts stay.</p>
                    <Check label="I understand, replace my records" checked={confirmReplace} onChange={setConfirmReplace} />
                  </Notice>
                )}
                {preview.foreign && (
                  <Check label="I am authorized to move this restaurant's business data into my account" checked={confirmMigration} onChange={setConfirmMigration} />
                )}
                {preview.needsAccountPassword && (
                  <Field label="Your account password">
                    <input type="password" autoComplete="current-password" className={fieldClass} value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} />
                  </Field>
                )}
                <Button size="sm" variant={mode === "complete" ? "danger" : "primary"} disabled={!ready} onClick={() => void restore()}>
                  <RotateCcw className="h-4 w-4" /> Confirm restore
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Section>
  );
}

function RestoreSummary({ result }: { result: RestoreResult }) {
  const added = result.summary.reduce((sum, r) => sum + r.create, 0);
  const updated = result.summary.reduce((sum, r) => sum + r.update, 0);
  const complete = !result.missingAssets.length;
  return (
    <>
      <Notice tone={complete ? "success" : "warning"}>
        <p className="font-semibold">{complete ? "Restoration completed and verified" : "Restored, with missing files"}</p>
        <p>{added} added · {updated} updated · {result.conflicts} conflicts kept as they were</p>
        {!complete && <p>{result.missingAssets.length} file(s) were not in the backup.</p>}
      </Notice>
      {result.warnings.length > 0 && (
        <Notice tone="warning">
          <ul className="list-disc pl-4">{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </Notice>
      )}
      {result.reprintQrCodes && (
        <Notice tone="warning">
          <p className="font-semibold">Replace your printed QR codes</p>
          <p>Public links now use this restaurant&apos;s address:</p>
          {result.publicLinks.map((link) => <p key={link} className="break-all">{link}</p>)}
        </Notice>
      )}
      <Notice>
        <p className="font-semibold">Check these integrations (secrets are never in backups)</p>
        <ol className="list-decimal pl-4">
          {result.integrations.map((i) => (
            <li key={i.name}>{i.name}: {i.configured ? "configured on this server" : "needs setup"}</li>
          ))}
          <li>Staff: reinvite restored members below before they can sign in</li>
          <li>Restaurant contact, bank and delivery details: review in Settings</li>
        </ol>
      </Notice>
    </>
  );
}
