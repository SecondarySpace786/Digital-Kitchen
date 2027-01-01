"use client";

import React, { useState } from "react";
import { OtpField } from "@/features/auth/OtpField";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  ArrowRight,
  Building2,
  Delete,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";

interface StaffLoginFormProps {
  lockedRestaurantSlug?: string;
  lockedRestaurantName?: string;
  defaultShowKeypad?: boolean;
}

export function StaffLoginForm({
  lockedRestaurantSlug,
  lockedRestaurantName,
  defaultShowKeypad = false,
}: StaffLoginFormProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [restaurantCode, setRestaurantCode] = useState(
    lockedRestaurantSlug ?? ""
  );
  const [employeeId, setEmployeeId] = useState("");
  const [secret, setSecret] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showKeypad, setShowKeypad] = useState(defaultShowKeypad);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const code = (lockedRestaurantSlug ?? restaurantCode).trim();
    const emp = employeeId.trim();
    const pinOrPass = secret.trim();

    if (!code || !emp || !pinOrPass) {
      setFormError(
        "Please enter Restaurant Code, Employee ID, and your PIN or password."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signIn("credentials", {
        loginType: "staff",
        restaurantCode: code,
        employeeId: emp,
        secret: pinOrPass,
        otp,
        redirect: false,
      });

      if (result?.code === "otp_required" || result?.code === "otp_invalid") {
        setNeedsOtp(true);
        setFormError(result.code === "otp_invalid" ? "That verification code is not correct." : null);
        return;
      }

      if (result?.code === "too_many") {
        setFormError("Too many sign-in attempts from this network. Wait ten minutes and try again.");
        return;
      }

      // Anything other than rejected credentials is a server fault, not a typing mistake.
      if (result?.error && result.error !== "CredentialsSignin") {
        setFormError("Sign-in is unavailable right now. Please tell the owner.");
        return;
      }

      if (!result || result.error) {
        setFormError(
          "Sign-in failed. Check your details. After 5 wrong tries an account locks for 15 minutes."
        );
        toast({
          variant: "error",
          title: "Staff sign in failed",
          description: "Please verify your Employee ID and PIN/password.",
        });
        return;
      }

      // Fetch server-verified role & landing route
      let destination = "/dashboard";
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (meRes.ok) {
          const me = await meRes.json();
          if (me?.landingRoute) {
            destination = me.landingRoute;
          }
          toast({
            variant: "success",
            title: `Welcome, ${me?.name ?? "Team Member"}`,
            description: `Opening your ${me?.role ?? ""} workspace...`,
          });
        }
      } catch {
        // fallback to /dashboard
      }

      router.push(destination);
      router.refresh();
    } catch {
      setFormError("Unable to reach authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleDigit = (digit: string) => {
    setSecret((prev) => (prev.length < 12 ? prev + digit : prev));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {formError}
        </div>
      )}

      {!lockedRestaurantSlug ? (
        <Input
          label="Restaurant Code / Slug"
          type="text"
          name="restaurantCode"
          placeholder="e.g. digital-restaurant"
          value={restaurantCode}
          onChange={(e) => setRestaurantCode(e.target.value)}
          leftIcon={<Building2 className="h-4 w-4" />}
          required
        />
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs">
          <Building2 className="h-4 w-4 text-amber-600 shrink-0" />
          <div className="min-w-0">
            <p className="font-bold text-zinc-900 truncate">
              {lockedRestaurantName ?? lockedRestaurantSlug}
            </p>
            <p className="font-mono text-[10px] text-zinc-500">
              /staff/{lockedRestaurantSlug}
            </p>
          </div>
        </div>
      )}

      <Input
        label="Employee ID or Work Email"
        type="text"
        name="employeeId"
        autoComplete="username"
        placeholder="e.g. EMP-001 or ahmed@restaurant.com"
        value={employeeId}
        onChange={(e) => setEmployeeId(e.target.value)}
        leftIcon={<UserCheck className="h-4 w-4" />}
        required
      />

      <Input
        label="Staff PIN or Password"
        type={showSecret ? "text" : "password"}
        name="secret"
        autoComplete="current-password"
        placeholder="6-digit PIN or password"
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        leftIcon={<KeyRound className="h-4 w-4" />}
        rightElement={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowKeypad((prev) => !prev)}
              title={showKeypad ? "Hide Numeric Keypad" : "Show Numeric Keypad"}
              className="text-zinc-400 hover:text-amber-600 cursor-pointer"
            >
              <Hash className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowSecret((prev) => !prev)}
              aria-label={showSecret ? "Hide PIN" : "Show PIN"}
              className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
            >
              {showSecret ? (
                <EyeOff className="motion-pop h-4 w-4" />
              ) : (
                <Eye className="motion-pop h-4 w-4" />
              )}
            </button>
          </div>
        }
        required
      />

      {/* Optional Touchscreen Numeric Keypad */}
      {showKeypad && (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-2.5">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-11 rounded-xl border border-zinc-200 bg-white text-sm font-bold text-zinc-900 shadow-2xs hover:bg-amber-50 hover:border-amber-300 active:scale-95 transition-all cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSecret("")}
            className="h-11 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-500 hover:bg-zinc-100 cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit("0")}
            className="h-11 rounded-xl border border-zinc-200 bg-white text-sm font-bold text-zinc-900 shadow-2xs hover:bg-amber-50 hover:border-amber-300 active:scale-95 transition-all cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setSecret((prev) => prev.slice(0, -1))}
            aria-label="Backspace"
            className="flex h-11 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            <Delete className="h-4 w-4" />
          </button>
        </div>
      )}

      {needsOtp && <OtpField value={otp} onChange={setOtp} />}

      <Button
        type="submit"
        variant="secondary"
        size="lg"
        isLoading={isSubmitting}
        className="w-full"
        rightIcon={<ArrowRight className="h-4 w-4" />}
      >
        Sign In to Staff Workspace
      </Button>

      <p className="text-center text-[11px] text-zinc-500">
        Your role and authorized dashboard are detected automatically by the server.
      </p>
    </form>
  );
}
