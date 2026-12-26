"use client";

import React, { useState } from "react";
import { ShieldCheck, Users } from "lucide-react";
import { LoginForm } from "@/features/auth/LoginForm";
import { StaffLoginForm } from "@/features/auth/StaffLoginForm";
import { cn } from "@/lib/utils";
import { SlidingTabs } from "@/components/motion/SlidingTabs";

export function UnifiedLoginTabs() {
  const [tab, setTab] = useState<"owner" | "staff">("owner");

  return (
    <div className="space-y-5">
      <SlidingTabs
        role="tablist"
        aria-label="Login type"
        className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1"
        indicatorClassName="rounded-lg bg-white shadow-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "owner"}
          onClick={() => setTab("owner")}
          className={cn(
            "relative inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
            tab === "owner"
              ? "bg-white text-zinc-900 shadow-xs group-data-[sliding]/tabs:bg-transparent group-data-[sliding]/tabs:shadow-none"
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
            "relative inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
            tab === "staff"
              ? "bg-white text-zinc-900 shadow-xs group-data-[sliding]/tabs:bg-transparent group-data-[sliding]/tabs:shadow-none"
              : "text-zinc-500 hover:text-zinc-800"
          )}
        >
          <Users className="h-3.5 w-3.5 text-amber-600" />
          Staff Login
        </button>
      </SlidingTabs>

      <div key={tab} className="motion-fade-in">
        {tab === "owner" ? <LoginForm /> : <StaffLoginForm />}
      </div>
    </div>
  );
}
