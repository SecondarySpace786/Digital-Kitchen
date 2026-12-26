"use client";

import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function PreviewBanner({ label }: { label: string }) {
  const [leaving, setLeaving] = useState(false);

  const exit = async () => {
    setLeaving(true);
    const res = await fetch("/api/preview", { method: "DELETE" });
    // A full load drops every screen rendered for the previewed role.
    if (res.ok) window.location.assign((await res.json()).href);
    else setLeaving(false);
  };

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-amber-600 px-4 py-2 text-sm font-semibold text-white">
      <span className="flex items-center gap-2">
        <Eye className="h-4 w-4 shrink-0" />
        Previewing {label}. Nothing can be changed.
      </span>
      <Button size="sm" variant="outline" onClick={() => void exit()} isLoading={leaving}>
        Exit preview
      </Button>
    </div>
  );
}
