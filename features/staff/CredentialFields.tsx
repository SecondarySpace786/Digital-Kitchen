"use client";

import React, { useState } from "react";
import { Check, Copy, Eye, EyeOff, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { generatePassword, generatePin, PASSWORD_RULES, PIN_LENGTH } from "@/lib/credentials";
import { cn } from "@/lib/utils";

/**
 * A new PIN or password with confirmation. The names and `new-password` hint stop
 * the browser filling in the signed-in user's saved login.
 */
export function SecretFields({
  kind,
  value,
  confirm,
  onChange,
  error,
  confirmError,
}: {
  kind: "pin" | "password";
  value: string;
  confirm: string;
  onChange: (value: string, confirm: string) => void;
  error?: string;
  confirmError?: string;
}) {
  const { toast } = useToast();
  const [shown, setShown] = useState(false);
  const isPin = kind === "pin";
  const label = isPin ? "PIN" : "Password";
  const clean = (next: string) => (isPin ? next.replace(/\D/g, "").slice(0, PIN_LENGTH) : next);
  const common = {
    type: shown ? "text" : "password",
    autoComplete: "new-password",
    inputMode: isPin ? ("numeric" as const) : undefined,
  };

  const generate = () => {
    const secret = isPin ? generatePin() : generatePassword();
    onChange(secret, secret);
    setShown(true);
  };
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => toast({ variant: "success", title: `${label} copied` }),
      () => toast({ variant: "error", title: "Could not copy" })
    );

  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input {...common} name={`employee-new-${kind}`} label={isPin ? `${PIN_LENGTH}-digit PIN` : "Initial password"} value={value} onChange={(e) => onChange(clean(e.target.value), confirm)} error={error} />
        <Input {...common} name={`employee-confirm-${kind}`} label={`Confirm ${label.toLowerCase()}`} value={confirm} onChange={(e) => onChange(value, clean(e.target.value))} error={confirmError} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={generate} leftIcon={<Wand2 className="h-3.5 w-3.5" />}>
          Generate {label.toLowerCase()}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShown(!shown)} leftIcon={shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}>
          {shown ? "Hide" : "Show"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy()} disabled={!value} leftIcon={<Copy className="h-3.5 w-3.5" />}>
          Copy
        </Button>
      </div>
      {!isPin && (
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
      )}
    </div>
  );
}
