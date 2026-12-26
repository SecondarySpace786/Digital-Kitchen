"use client";

import React, { useState } from "react";
import { ShieldCheck, Users } from "lucide-react";
import { LoginForm } from "@/features/auth/LoginForm";
import { StaffLoginForm } from "@/features/auth/StaffLoginForm";
import { cn } from "@/lib/utils";

export function UnifiedLoginTabs() {
  const [tab, setTab] = useState<"owner" | "staff">("owner");

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Login type"
        className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "owner"}
          onClick={() => setTab("owner")}
          className={cn(
            "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
            tab === "owner"
              ? "bg-white text-zinc-900 shadow-xs"
              : "text-zinc-500 hover:text-zinc-800"
          )}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
          Owner Login
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "staff"}
          onClick={() => setTab("staff")}
          className={cn(
            "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
            tab === "staff"
              ? "bg-white text-zinc-900 shadow-xs"
              : "text-zinc-500 hover:text-zinc-800"
          )}
        >
          <Users className="h-3.5 w-3.5 text-amber-600" />
          Staff Login
        </button>
      </div>

      {tab === "owner" ? <LoginForm /> : <StaffLoginForm />}
    </div>
  );
}
