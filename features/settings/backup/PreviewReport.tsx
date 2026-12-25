import React from "react";
import { MODULES } from "@/lib/backup/registry";
import { formatBytes, formatDate } from "./api";
import { Notice } from "./parts";
import type { RestorePreview } from "./types";

const moduleLabel = (id: string) => MODULES.find((m) => m.id === id)?.label ?? id;

export function PreviewReport({ preview }: { preview: RestorePreview }) {
  const rows = preview.summary.filter((row) => row.backup || row.existing);
  const facts = [
    ["Restaurant", preview.restaurantName],
    ["Created", formatDate(preview.createdAt)],
    ["Version", preview.version],
    ["File size", formatBytes(preview.size)],
    ["Records", preview.totalRecords],
    ["Images", preview.totalImages],
    ["Integrity", preview.integrity],
    ["Protection", preview.passwordProtected ? "Password" : "None"],
  ];

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-zinc-200 bg-white p-3 text-xs sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={String(label)}>
            <dt className="text-zinc-500">{label}</dt>
            <dd className="font-semibold text-zinc-900 break-words">{value}</dd>
          </div>
        ))}
      </dl>

      {preview.errors.length > 0 && (
        <Notice tone="error">
          <p className="font-semibold">This backup cannot be restored:</p>
          <ul className="list-decimal pl-4">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </Notice>
      )}

      {preview.foreign && (
        <Notice tone="info">
          <p className="font-semibold">Moving data into this account</p>
          <p>Your login email, password, PIN, profile, permissions and subscription stay exactly as they are. The previous owner gets no access, and their restaurant is not touched.</p>
        </Notice>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full min-w-[30rem] text-left text-xs">
            <thead className="text-zinc-500">
              <tr>
                {["Records", "Existing", "Backup", "New", "Update", "Same", "Conflicts", "Skipped"].map((h) => (
                  <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-800 tabular-nums">
              {rows.map((row) => (
                <tr key={row.model}>
                  <td className="px-2 py-1 font-medium">{row.model}</td>
                  {[row.existing, row.backup, row.create, row.update, row.unchanged, row.conflicts, row.skipped].map((n, i) => (
                    <td key={i} className="px-2 py-1">{n}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {preview.requiredModules.length > 0 && (
        <Notice tone="warning">
          Your selection depends on records from <strong>{preview.requiredModules.map(moduleLabel).join(", ")}</strong>. Only the records needed will be added.
        </Notice>
      )}
      {preview.missingAssets.length > 0 && (
        <Notice tone="warning">{preview.missingAssets.length} file(s) are missing from this backup and cannot be restored.</Notice>
      )}
      {preview.warnings.length > 0 && (
        <Notice tone="warning">
          <ul className="list-disc pl-4">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </Notice>
      )}
      {preview.conflicts.length > 0 && (
        <details className="rounded-xl border border-zinc-200 bg-white p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-zinc-700">{preview.conflicts.length} conflict(s): your newer records are kept</summary>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-zinc-500">
            {preview.conflicts.map((c) => <li key={c.model + c.id}>{c.model}: {c.reason}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
