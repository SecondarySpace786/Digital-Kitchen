import React from "react";
import { ShieldCheck } from "lucide-react";

interface WorkspaceNoticeBannerProps {
  title?: string;
  description?: string;
}

export function WorkspaceNoticeBanner({
  title = "Temporary PIN Access Mode",
  description = "You are signed in without requiring restaurant registration or an active PostgreSQL workspace. Connect PostgreSQL and provision a restaurant later to persist operational data.",
}: WorkspaceNoticeBannerProps) {
  return (
    <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/75 px-4 py-3 text-xs text-amber-950">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
        <ShieldCheck className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0">
        <p className="font-semibold text-amber-950">{title}</p>
        <p className="mt-0.5 text-amber-900/80 leading-relaxed">{description}</p>
      </div>
    </div>
  );
}
