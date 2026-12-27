"use client";

import { useSecretMatch } from "@/components/ui/useSecretMatch";
import { PasswordRules } from "@/components/ui/PasswordRules";
import React, { useState } from "react";
import { Copy, Eye, EyeOff, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { generatePassword, generatePin, PIN_LENGTH } from "@/lib/credentials";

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
  const match = useSecretMatch(value, confirm, isPin ? "PINs" : "Passwords");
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
        <div>
          <Input {...common} name={`employee-confirm-${kind}`} label={`Confirm ${label.toLowerCase()}`} value={confirm} onChange={(e) => onChange(value, clean(e.target.value))} error={match.state === "mismatch" ? undefined : confirmError} {...match.inputProps} />
          {match.message}
        </div>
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
      {!isPin && <PasswordRules value={value} />}
    </div>
  );
}
