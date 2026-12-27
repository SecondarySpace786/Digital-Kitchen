import React from "react";
import { AccountSecurity } from "@/features/security/AccountSecurity";

export default function SecurityPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-zinc-900">Account Security</h1>
        <p className="text-xs text-zinc-500">Two-factor sign-in, your devices and sign-in history.</p>
      </div>
      <AccountSecurity />
    </div>
  );
}
