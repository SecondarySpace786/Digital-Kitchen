"use client";

import React from "react";
import type { Network } from "./data";
import { Card, Facts, when } from "./parts";

const RULES = [
  "Every device holds its own key, which never leaves it. Being in the same Wi-Fi is not enough.",
  "All local traffic is encrypted. Devices accept only the certificate of your Hub.",
  "What somebody may do comes from their role in TableOS. Passwords and PINs are never stored on the Hub.",
  "The Hub calls TableOS. Nothing has to be opened in your router, and the Hub is never reachable from the internet.",
  "Do not connect the Hub's computer or staff devices to the guest Wi-Fi.",
  "Lost a device? Remove its access under Connected Devices. This also works from home, and the Hub follows when it is next online.",
];

export function SecurityTab({ network: { overview, status } }: { network: Network }) {
  const { hub } = overview;
  return (
    <div className="space-y-4">
      {hub && (
        <Card title="Identity of the Hub" note="Compare this with the Hub's own page if a device ever shows a warning.">
          <p className="font-mono break-all text-zinc-900">{hub.fingerprint}</p>
          <div className="mt-3"><Facts facts={[["Connected by", hub.pairedBy ?? "A manager"], ["Since", when(hub.pairedAt)], ["Address certificate", status ? `renews itself, now until ${when(status.certificate.expiresAt)}` : "Only on connected devices"], ["Devices trust the Hub until", status ? when(status.certificate.authorityExpiresAt) : "Only on connected devices"], ["Trusted devices", String(overview.devices.filter((d) => d.status === "TRUSTED").length)], ["Waiting for approval", String(overview.devices.filter((d) => d.status === "PENDING").length)], ["Access removed", String(overview.devices.filter((d) => d.status === "REVOKED").length)]]} /></div>
        </Card>
      )}
      <Card title="How the local network is protected"><ol className="list-decimal space-y-2 pl-5 text-zinc-700">{RULES.map((r) => <li key={r}>{r}</li>)}</ol></Card>
    </div>
  );
}
