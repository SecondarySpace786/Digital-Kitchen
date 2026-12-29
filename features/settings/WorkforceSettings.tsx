import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PinDeviceControls } from "@/features/staff/PinDeviceControls";

const LINKS = [
  { href: "/dashboard/staff", label: "Employees", hint: "Accounts, sign-in details, salary and schedule." },
  { href: "/dashboard/staff?tab=assignments", label: "Assignments", hint: "Tables, zones and kitchen stations." },
  { href: "/dashboard/staff?tab=roles", label: "Roles & Permissions", hint: "What each role may see and do.", ownerOnly: true },
];

/** `pinDevicesOnly` is null for people who may not change it. */
export function WorkforceSettings({ pinDevicesOnly }: { pinDevicesOnly: boolean | null }) {
  const isOwner = pinDevicesOnly !== null;
  return (
    <div className="space-y-6">
      {isOwner && <PinDeviceControls required={pinDevicesOnly} />}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h3 className="text-sm font-bold text-zinc-900">Staff setup</h3>
        <p className="text-xs text-zinc-500">These are managed on the Team &amp; Roles page.</p>
        <ul className="mt-3 divide-y divide-zinc-100">
          {LINKS.filter((link) => isOwner || !link.ownerOnly).map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="group flex items-center gap-3 py-3 text-xs font-semibold text-zinc-900 hover:text-amber-700">
                <span className="min-w-0 flex-1">{link.label}<span className="block font-normal text-zinc-500">{link.hint}</span></span>
                <ArrowRight className="h-4 w-4 text-zinc-400" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
