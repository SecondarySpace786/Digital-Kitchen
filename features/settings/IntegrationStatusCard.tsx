import React from "react";
import { Mail, MessageCircle, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

const SERVICES = [
  { key: "email", label: "Email (Gmail SMTP or Resend)", icon: Mail, hint: "Sends receipts, booking confirmations and password resets." },
  { key: "whatsapp", label: "WhatsApp Cloud API", icon: MessageCircle, hint: "Sends order, waiter call and booking alerts." },
  { key: "gemini", label: "Gemini", icon: Sparkles, hint: "Writes captions and creates marketing images." },
] as const;

export type IntegrationStatus = Record<(typeof SERVICES)[number]["key"], boolean>;

/** Shows only whether each service is set up. Keys and passwords stay on the server. */
export function IntegrationStatusCard({ status }: { status: IntegrationStatus }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h3 className="text-sm font-bold text-zinc-900">Connected services</h3>
      <p className="text-xs text-zinc-500">Set up by whoever hosts TableOS, in the server&apos;s environment settings.</p>
      <ul className="mt-3 divide-y divide-zinc-100">
        {SERVICES.map(({ key, label, icon: Icon, hint }) => (
          <li key={key} className="flex items-center gap-3 py-3 text-xs">
            <Icon className="h-4 w-4 shrink-0 text-amber-700" />
            <span className="min-w-0 flex-1 font-semibold text-zinc-900">{label}<span className="block font-normal text-zinc-500">{hint}</span></span>
            <Badge variant={status[key] ? "success" : "neutral"}>{status[key] ? "Connected" : "Not set up"}</Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}
