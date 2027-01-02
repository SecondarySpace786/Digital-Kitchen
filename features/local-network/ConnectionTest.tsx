"use client";

import React, { useState, useSyncExternalStore } from "react";
import { CheckCircle2, Download, ExternalLink, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { diagnose, type Evidence, type Finding } from "@/lib/local-hub/diagnosis";
import { platformOf, type Platform } from "@/lib/local-hub/platform";
import { linkButton } from "@/features/roles/workspace";
import { collectEvidence } from "./probe";

export interface HubPlace { hubId: string; addresses: string[]; port: number }

const TRUST: [Platform, string, string[]][] = [
  ["windows", "Windows (Chrome, Edge or Firefox)", ["Open the downloaded file and choose “Install certificate”.", "Choose “Local machine” if you may, otherwise “Current user”.", "Choose “Place all certificates in the following store” and pick “Trusted Root Certification Authorities”.", "Close the browser completely and open it again."]],
  ["android", "Android (Chrome)", ["Android asks for a screen lock first. Set one if the device has none.", "Settings, Security, More security settings, Encryption & credentials, Install a certificate, CA certificate. Some phones name this differently: search the settings for “CA certificate”.", "Choose the downloaded file and confirm. Android may say afterwards that the network can be monitored: that is its general note for every own certificate.", "Close Chrome completely and open it again."]],
  ["apple", "iPhone and iPad (Safari)", ["Allow the download, then open Settings and tap “Profile downloaded”, Install.", "Then Settings, General, About, Certificate Trust Settings: switch on the Hub's certificate."]],
  ["mac", "Mac (Chrome or Safari)", ["Open the file: it goes into Keychain Access.", "Double-click it there, open “Trust” and choose “Always trust”."]],
];

const REMOVE: Record<Platform, string> = {
  windows: "Press Windows+R, type certmgr.msc, open “Trusted Root Certification Authorities”, Certificates, and delete “TableOS Restaurant Hub” (older Hubs are called “Local Hub”).",
  android: "Settings, Security, Encryption & credentials, User credentials: open the entry of the Hub and remove it.",
  apple: "Settings, General, VPN & Device Management: open the profile of the Hub and remove it.",
  mac: "Open Keychain Access, find “TableOS Restaurant Hub” (older Hubs are called “Local Hub”) and delete it.",
};
const nothing = () => () => {};
const thisPlatform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

/** How a device learns to trust this one Hub. The certificate is limited to local addresses, so it cannot be used for any website. */
export function TrustSteps({ place }: { place: HubPlace }) {
  const mine = useSyncExternalStore(nothing, thisPlatform, () => null);
  const ordered = [...TRUST].sort(([a], [b]) => Number(b === mine) - Number(a === mine));
  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap gap-2">
        <a href={`/api/local-hub/certificate?hub=${place.hubId}`} download="tableos-local-hub.crt" className={linkButton}><Download className="h-3.5 w-3.5" />Certificate for this device</a>
        {place.addresses[0] && <a href={`https://${place.addresses[0]}:${place.port}/`} target="_blank" rel="noreferrer" className={linkButton}><ExternalLink className="h-3.5 w-3.5" />Open the Hub&apos;s page</a>}
      </div>
      <p className="text-zinc-600">If the Hub&apos;s page opens without a warning, this device trusts it. If you see a warning, do not skip it: install the certificate first.</p>
      {ordered.map(([platform, name, steps]) => (
        <details key={`${platform}-${mine}`} open={platform === mine} className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
          <summary className="cursor-pointer font-semibold text-zinc-900">{name}{platform === mine && " – this device"}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-zinc-600">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="mt-2 text-zinc-500"><strong>To remove it later:</strong> {REMOVE[platform]}</p>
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
