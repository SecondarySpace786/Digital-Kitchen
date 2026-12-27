import React from "react";
import { KeyRound } from "lucide-react";
import { Input } from "@/components/ui/Input";

export function OtpField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Input
      label="Verification code"
      name="otp"
      inputMode="numeric"
      autoComplete="one-time-code"
      placeholder="6-digit code or recovery code"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      leftIcon={<KeyRound className="h-4 w-4" />}
      autoFocus
      required
    />
  );
}
