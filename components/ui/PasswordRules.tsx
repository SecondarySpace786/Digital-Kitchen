import React from "react";
import { Check } from "lucide-react";
import { PASSWORD_RULES } from "@/lib/credentials";
import { cn } from "@/lib/utils";

export function PasswordRules({ value }: { value: string }) {
  return (
    <ul className="grid gap-1 text-xs sm:grid-cols-2">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(value);
        return (
          <li key={rule.label} className={cn("flex items-center gap-1.5", met ? "text-emerald-700" : "text-zinc-500")}>
            <Check className={cn("h-3.5 w-3.5", !met && "opacity-30")} /> {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
