"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Copy, Download, Mail, MessageCircle, Printer } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { contactEmail } from "@/lib/employee";
import { renderLoginCard } from "@/lib/login-card";
import { ROLE_LABELS } from "@/lib/rbac";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp-link";
import { requestJson } from "./request";
import type { TeamOptions } from "./team";
import type { Saved } from "./wizard/EmployeeWizard";

export function SuccessDialog({
  saved: { member, invitation },
  options,
  restaurantName,
  restaurantSlug,
  onAddAnother,
  onClose,
}: {
  saved: Saved;
  options: TeamOptions;
  restaurantName: string;
  restaurantSlug: string;
  onAddAnother: () => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [qr, setQr] = useState("");
  const [sending, setSending] = useState(false);
  const loginUrl = `${window.location.origin}/staff/${restaurantSlug}`;
  const employeeId = member.employeeCode ?? "";

  useEffect(() => {
    void QRCode.toDataURL(loginUrl, { width: 240, margin: 2 }).then(setQr);
  }, [loginUrl]);

  const card = () => renderLoginCard({ restaurantName, restaurantCode: restaurantSlug, employeeName: member.name, employeeId, loginUrl, qrDataUrl: qr });
  const copy = (text: string, what: string) => void navigator.clipboard.writeText(text).then(() => toast({ variant: "success", title: `${what} copied` }));

  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([card()], { type: "text/html" }));
    link.download = `${employeeId}-login-card.html`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const print = () => {
    const page = window.open("", "_blank", "width=420,height=620");
    if (!page) return toast({ variant: "error", title: "Allow pop-ups to print" });
    page.document.write(card());
    page.document.close();
    page.onload = () => page.print();
  };
  const invite = async () => {
    setSending(true);
    try {
      const { invitation: result } = await requestJson<Saved>(`/api/staff/${member.id}/actions`, "POST", { action: "invite" });
      toast(result?.sent ? { variant: "success", title: "Invitation sent" } : { variant: "error", title: "Invitation not sent", description: result?.reason });
    } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
    } finally {
      setSending(false);
    }
  };

  const tables = member.assignedTables.map((t) => t.number).join(", ");
  const zones = [...new Set([...member.workProfile.zones, ...options.tables.filter((t) => member.assignedTables.some((a) => a.id === t.id)).map((t) => t.zone)])].join(", ");
  const message = `Your ${restaurantName} staff account is ready.\nEmployee ID: ${employeeId}\nRestaurant code: ${restaurantSlug}\nSign in: ${loginUrl}`;
  const rows = [
    ["Employee", member.name],
    ["Employee ID", employeeId],
    ["Restaurant code", restaurantSlug],
    ["Role", ROLE_LABELS[member.role]],
    ["Assigned zones", zones || "None"],
    ["Assigned tables", tables || "None"],
    ["Account status", !member.isActive ? "Inactive" : member.hasPin || member.hasPassword ? "Active" : "Pending activation"],
  ];

  return (
    <Modal open size="lg" onClose={onClose} title="Employee account created" footer={
      <>
        <Button variant="outline" onClick={onAddAnother}>Add another employee</Button>
        <Button variant="secondary" onClick={onClose}>Done</Button>
      </>
    }>
      <div className="space-y-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
          <CheckCircle2 className="h-5 w-5" /> {member.name} has been added.
        </p>
        {invitation && !invitation.sent && <p className="text-xs font-medium text-rose-600">The invitation email was not sent. {invitation.reason}</p>}
        <div className="flex flex-col gap-4 sm:flex-row">
          <dl className="flex-1 space-y-1 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-zinc-100 py-1">
                <dt className="text-zinc-500">{label}</dt>
                <dd className="text-right font-semibold text-zinc-900">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="Staff login QR code" className="h-32 w-32 rounded-xl bg-[#fff] p-1" />}
            <p className="max-w-40 break-all text-center text-[11px] text-zinc-500">{loginUrl}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={() => copy(employeeId, "Employee ID")}>Copy ID</Button>
          <Button size="sm" variant="outline" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={() => copy(loginUrl, "Login link")}>Copy login link</Button>
          <Button size="sm" variant="outline" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={download} disabled={!qr}>Download card</Button>
          <Button size="sm" variant="outline" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={print} disabled={!qr}>Print card</Button>
          <Button size="sm" variant="outline" leftIcon={<Mail className="h-3.5 w-3.5" />} onClick={() => void invite()} isLoading={sending} disabled={!contactEmail(member.email)}>Email invitation</Button>
          <Button size="sm" variant="outline" leftIcon={<MessageCircle className="h-3.5 w-3.5" />} onClick={() => window.open(buildWhatsAppShareUrl(message, member.phone), "_blank", "noopener")}>WhatsApp instructions</Button>
        </div>
      </div>
    </Modal>
  );
}
