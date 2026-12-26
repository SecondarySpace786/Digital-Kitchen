"use client";

import { escapeHtml } from "@/lib/login-card";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Copy,
  Download,
  ExternalLink,
  Printer,
  QrCode,
} from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

interface StaffLoginQrCardProps {
  restaurantName: string;
  restaurantSlug: string;
}

export function StaffLoginQrCard({
  restaurantName,
  restaurantSlug,
}: StaffLoginQrCardProps) {
  const { toast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [origin, setOrigin] = useState<string>("");

  const relativePath = `/staff/${restaurantSlug}`;
  const fullUrl = origin ? `${origin}${relativePath}` : relativePath;

  useEffect(() => {
    const resolvedOrigin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = resolvedOrigin
      ? `${resolvedOrigin}${relativePath}`
      : relativePath;

    let cancelled = false;
    QRCode.toDataURL(url, { width: 240, margin: 2 })
      .then((dataUrl) => {
        if (!cancelled) {
          setOrigin(resolvedOrigin);
          setQrDataUrl(dataUrl);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [relativePath]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      toast({ variant: "success", title: "Staff Login link copied" });
    } catch {
      toast({ variant: "error", title: "Could not copy link" });
    }
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `${restaurantSlug}-staff-login-qr.png`;
    link.click();
  };

  const handlePrint = () => {
    if (!qrDataUrl) return;
    const win = window.open("", "_blank", "width=420,height=560");
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Staff Login QR — ${escapeHtml(restaurantName)}</title>
          <style>
            body { font-family: system-ui, sans-serif; text-align:center; padding:32px; color:#18181b; }
            h1 { margin:0 0 6px; font-size:20px; }
            p { margin:4px 0; font-size:12px; color:#52525b; }
            img { margin:20px auto; display:block; width:220px; height:220px; border:1px solid #e4e4e7; border-radius:16px; padding:10px; }
            code { font-family:monospace; background:#f4f4f5; padding:4px 8px; border-radius:6px; font-size:12px; }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(restaurantName)}</h1>
          <p><strong>Staff Login Portal</strong></p>
          <img src="${qrDataUrl}" alt="Staff Login QR" />
          <p>Restaurant Code: <code>${restaurantSlug}</code></p>
          <p style="margin-top:10px;font-size:11px;">Scan to sign in with your Employee ID &amp; personal PIN.</p>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2.5 flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <QrCode className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Staff Login QR Code &amp; Dedicated URL
              </h3>
              <p className="text-xs text-zinc-500">
                Separate from customer ordering QR codes — contains zero PINs or credentials.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Restaurant Code
              </p>
              <p className="font-mono font-bold text-zinc-900">
                {restaurantSlug}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Staff Login URL
              </p>
              <p className="truncate font-mono font-semibold text-zinc-800">
                {fullUrl}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleCopy()}
              leftIcon={<Copy className="h-3.5 w-3.5" />}
            >
              Copy Link
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleDownload}
              disabled={!qrDataUrl}
              leftIcon={<Download className="h-3.5 w-3.5" />}
            >
              Download QR
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handlePrint}
              disabled={!qrDataUrl}
              leftIcon={<Printer className="h-3.5 w-3.5" />}
            >
              Print QR
            </Button>
            <Link
              href={relativePath}
              target="_blank"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
            >
              Open Staff Portal
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-[#f8f7f4] p-3">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt="Staff Login QR Code"
              className="h-28 w-28 rounded-lg bg-white p-1"
            />
          ) : (
            <div className="h-28 w-28 animate-pulse rounded-lg bg-zinc-200" />
          )}
          <span className="mt-1.5 text-[10px] font-semibold text-zinc-500">
            Scan for Staff Login
          </span>
        </div>
      </div>
    </section>
  );
}
