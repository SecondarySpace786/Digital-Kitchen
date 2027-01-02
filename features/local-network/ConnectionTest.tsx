"use client";

import React, { useState } from "react";
import { CheckCircle2, Download, ExternalLink, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { diagnose, type Evidence, type Finding } from "@/lib/local-hub/diagnosis";
import { linkButton } from "@/features/roles/workspace";
import { collectEvidence } from "./probe";

export interface HubPlace { hubId: string; addresses: string[]; port: number }

const TRUST: [string, string[]][] = [
  ["Windows (Chrome or Edge)", ["Open the downloaded file and choose “Install certificate”.", "Choose “Local machine” if you may, otherwise “Current user”.", "Choose “Place all certificates in the following store” and pick “Trusted Root Certification Authorities”.", "Close the browser completely and open it again."]],
  ["Android (Chrome)", ["Settings, Security, More security settings, Encryption & credentials, Install a certificate, CA certificate.", "Choose the downloaded file and confirm."]],
  ["iPhone and iPad (Safari)", ["Allow the download, then open Settings and tap “Profile downloaded”, Install.", "Then Settings, General, About, Certificate Trust Settings: switch on the Hub's certificate."]],
  ["Mac (Chrome or Safari)", ["Open the file: it goes into Keychain Access.", "Double-click it there, open “Trust” and choose “Always trust”."]],
];

/** How a device learns to trust this one Hub. The certificate is limited to local addresses, so it cannot be used for any website. */
export function TrustSteps({ place }: { place: HubPlace }) {
  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap gap-2">
        <a href={`/api/local-hub/certificate?hub=${place.hubId}`} download="tableos-local-hub.crt" className={linkButton}><Download className="h-3.5 w-3.5" />Certificate for this device</a>
        {place.addresses[0] && <a href={`https://${place.addresses[0]}:${place.port}/`} target="_blank" rel="noreferrer" className={linkButton}><ExternalLink className="h-3.5 w-3.5" />Open the Hub&apos;s page</a>}
      </div>
      <p className="text-zinc-600">If the Hub&apos;s page opens without a warning, this device trusts it. If you see a warning, do not skip it: install the certificate first.</p>
      {TRUST.map(([name, steps]) => (
        <details key={name} className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
          <summary className="cursor-pointer font-semibold text-zinc-900">{name}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-zinc-600">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </details>
      ))}
    </div>
  );
}

/** Answers "why does this device not reach the Hub" in words that help. */
export function ConnectionTest({ place, hubOnline = null, onDone }: { place: HubPlace | null; hubOnline?: boolean | null; onDone?: (ok: boolean) => void }) {
  const [state, setState] = useState<{ running: boolean; finding: Finding | null; evidence: Evidence | null }>({ running: false, finding: null, evidence: null });
  const { finding, evidence } = state;
  const test = async () => {
    setState((s) => ({ ...s, running: true }));
    const found = await collectEvidence(place, hubOnline);
    const result = diagnose(found);
    setState({ running: false, finding: result, evidence: found });
    onDone?.(result.ok);
  };
  return (
    <div className="space-y-3 text-xs">
      <Button size="sm" variant="secondary" isLoading={state.running} onClick={() => void test()}>Test Local Connection</Button>
      {finding && (
        <div role="status" className={finding.ok ? "rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900" : "rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900"}>
          <p className="flex items-start gap-2 font-semibold">{finding.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> : <XCircle className="h-4 w-4 shrink-0" aria-hidden />}{finding.title}</p>
          {finding.advice.length > 0 && <ol className="mt-2 list-decimal space-y-1 pl-9">{finding.advice.map((a) => <li key={a}>{a}</li>)}</ol>}
          {evidence && evidence.probes.length > 0 && <p className="mt-2 pl-6 opacity-80">{evidence.probes.map((p) => `${p.address}: ${{ open: "answers", "other-hub": "another Hub", refused: "refused", silent: "no answer" }[p.result]} (${Math.round(p.ms)} ms)`).join(" · ")}</p>}
        </div>
      )}
      {finding && !finding.ok && place && finding.code === "NOT_TRUSTED" && <TrustSteps place={place} />}
    </div>
  );
}
