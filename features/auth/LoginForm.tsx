"use client";

import React, { useState } from "react";
import { OtpField } from "@/features/auth/OtpField";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Mail, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useToast } from "@/components/ui/ToastProvider";
import { loginSchema } from "@/lib/validations/auth";

export function LoginForm() {
  const router = useRouter();
  const { toast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        email: flattened.email?.[0],
        password: flattened.password?.[0],
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signIn("credentials", {
        email: parsed.data.email,
        password: parsed.data.password,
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
        setFormError("Sign-in is unavailable right now. Check the server log and try again.");
        return;
      }

      if (!result || result.error) {
        setFormError("Invalid email or password, or your account is inactive.");
        toast({
          variant: "error",
          title: "Sign in failed",
          description: "Please verify your credentials and try again.",
        });
        return;
      }

      let destination = "/dashboard";
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (meRes.ok) {
          const me = await meRes.json();
          if (me?.landingRoute) {
            destination = me.landingRoute;
          }
        }
      } catch {
        // fallback to /dashboard
      }

      toast({
        variant: "success",
        title: "Welcome back",
        description: "Redirecting to your workspace...",
      });
      router.push(destination);
      router.refresh();
    } catch {
      setFormError("Unable to reach authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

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

      <Input
        label="Work Email"
        type="email"
        name="email"
        autoComplete="email"
        placeholder="owner@bistro.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fieldErrors.email}
        leftIcon={<Mail className="h-4 w-4" />}
        required
      />

      <PasswordInput
        label="Password"
        name="password"
        autoComplete="current-password"
        placeholder="Enter your password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={fieldErrors.password}
        required
      />

      <p className="-mt-2 text-right text-xs">
        <Link
          href="/forgot-password"
          className="font-semibold text-amber-700 hover:text-amber-800 underline underline-offset-2"
        >
          Forgot password?
        </Link>
      </p>

      {needsOtp && <OtpField value={otp} onChange={setOtp} />}

      <Button
        type="submit"
        size="lg"
        className="w-full"
        isLoading={isSubmitting}
        rightIcon={<ArrowRight className="h-4 w-4" />}
      >
        Sign in to Workspace
      </Button>

      <p className="pt-2 text-center text-xs text-zinc-500">
        New restaurant on TableOS?{" "}
        <Link
          href="/register"
          className="font-semibold text-amber-700 hover:text-amber-800 underline underline-offset-2"
        >
          Create a restaurant workspace
        </Link>
      </p>
    </form>
  );
}
