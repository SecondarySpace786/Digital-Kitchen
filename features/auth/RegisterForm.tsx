"use client";

import { useSecretMatch } from "@/components/ui/useSecretMatch";
import { PasswordInput } from "@/components/ui/PasswordInput";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  Building2,
  CheckCircle2,
  Globe,
  Mail,
  MapPin,
  Phone,
  User,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { slugify } from "@/lib/utils";
import { registerRestaurantSchema } from "@/lib/validations/auth";

export function RegisterForm() {
  const router = useRouter();
  const { toast } = useToast();

  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const match = useSecretMatch(password, confirmPassword);
  const passwordReady = password.length >= 8 && match.matches;
  const [restaurantName, setRestaurantName] = useState("");
  const [restaurantSlug, setRestaurantSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [currency, setCurrency] = useState<
    "USD" | "PKR" | "EUR" | "GBP" | "AED" | "SAR"
  >("USD");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const normalizedCandidateSlug = slugify(restaurantSlug);

  useEffect(() => {
    if (normalizedCandidateSlug.length < 2) {
      return;
    }

    const timer = window.setTimeout(async () => {
      setSlugStatus("checking");
      try {
        const res = await fetch(
          `/api/restaurants/slug-check?slug=${encodeURIComponent(
            normalizedCandidateSlug
          )}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { available: boolean };
        setSlugStatus(data.available ? "available" : "taken");
      } catch {
        setSlugStatus("idle");
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [normalizedCandidateSlug]);

  const effectiveSlugStatus =
    normalizedCandidateSlug.length < 2 ? "idle" : slugStatus;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!passwordReady) return;
    setFormError(null);
    setFieldErrors({});

    let detectedTimezone = "UTC";
    try {
      detectedTimezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      detectedTimezone = "UTC";
    }

    const payload = {
      ownerName,
      email,
      password,
      restaurantName,
      restaurantSlug: slugify(restaurantSlug || restaurantName),
      phone,
      address,
      currency,
      timezone: detectedTimezone,
    };

    const parsed = registerRestaurantSchema.safeParse(payload);
    if (!parsed.success) {
      const rawErrors = parsed.error.flatten().fieldErrors;
      const mapped: Record<string, string> = {};
      for (const [key, messages] of Object.entries(rawErrors)) {
        if (messages?.[0]) mapped[key] = messages[0];
      }
      setFieldErrors(mapped);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const body = await res.json();

      if (!res.ok) {
        const message =
          body?.error?.message ?? "Unable to register restaurant workspace.";
        setFormError(message);

        if (body?.error?.details && typeof body.error.details === "object") {
          const mapped: Record<string, string> = {};
          for (const [key, messages] of Object.entries(
            body.error.details as Record<string, string[]>
          )) {
            if (Array.isArray(messages) && messages[0]) {
              mapped[key] = messages[0];
            }
          }
          setFieldErrors(mapped);
        }

        toast({
          variant: "error",
          title: "Registration failed",
          description: message,
        });
        return;
      }

      const signInResult = await signIn("credentials", {
        email: parsed.data.email,
        password: parsed.data.password,
        redirect: false,
      });

      if (signInResult?.error) {
        toast({
          variant: "info",
          title: "Workspace created",
          description: "Please sign in with your new account.",
        });
        router.push("/login");
        return;
      }

      toast({
        variant: "success",
        title: "Restaurant workspace ready",
        description: `${parsed.data.restaurantName} is provisioned and live.`,
      });
      router.push("/dashboard");
      router.refresh();
    } catch {
      setFormError("Network error while creating your workspace.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {formError}
        </div>
      )}

      <div className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
          1. Owner Account
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Full Name"
            placeholder="Ayesha Khan"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            error={fieldErrors.ownerName}
            leftIcon={<User className="h-4 w-4" />}
            required
          />
          <Input
            label="Business Email"
            type="email"
            placeholder="ayesha@spicegarden.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            leftIcon={<Mail className="h-4 w-4" />}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <PasswordInput
            label="Password"
            autoComplete="new-password"
            placeholder="Minimum 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            required
          />
          <div>
            <PasswordInput
              label="Confirm password"
              autoComplete="new-password"
              placeholder="Repeat password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              {...match.inputProps}
            />
            {match.message}
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-zinc-100 pt-4">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
          2. Restaurant Workspace
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Restaurant Name"
            placeholder="Spice Garden Bistro"
            value={restaurantName}
            onChange={(e) => {
              const nextName = e.target.value;
              setRestaurantName(nextName);
              if (!slugTouched) {
                setRestaurantSlug(slugify(nextName));
              }
            }}
            error={fieldErrors.restaurantName}
            leftIcon={<Building2 className="h-4 w-4" />}
            required
          />
          <Input
            label="Menu URL Slug"
            placeholder="spice-garden-bistro"
            value={restaurantSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setRestaurantSlug(e.target.value.toLowerCase());
            }}
            error={
              fieldErrors.restaurantSlug ??
              (effectiveSlugStatus === "taken"
                ? "This URL slug is already taken."
                : undefined)
            }
            hint={
              effectiveSlugStatus === "available"
                ? `QR links will use /r/${slugify(restaurantSlug)}`
                : "Lowercase letters, numbers, and hyphens"
            }
            leftIcon={<Globe className="h-4 w-4" />}
            rightElement={
              effectiveSlugStatus === "available" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : effectiveSlugStatus === "taken" ? (
                <XCircle className="h-4 w-4 text-rose-600" />
              ) : null
            }
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Phone (Optional)"
            placeholder="+92 300 1234567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldErrors.phone}
            leftIcon={<Phone className="h-4 w-4" />}
          />
          <div className="w-full space-y-1.5">
            <label
              htmlFor="currency-select"
              className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
            >
              Currency
            </label>
            <select
              id="currency-select"
              value={currency}
              onChange={(e) =>
                setCurrency(
                  e.target.value as
                    | "USD"
                    | "PKR"
                    | "EUR"
                    | "GBP"
                    | "AED"
                    | "SAR"
                )
              }
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            >
              <option value="USD">USD — US Dollar ($)</option>
              <option value="PKR">PKR — Pakistani Rupee (Rs)</option>
              <option value="EUR">EUR — Euro (€)</option>
              <option value="GBP">GBP — British Pound (£)</option>
              <option value="AED">AED — UAE Dirham</option>
              <option value="SAR">SAR — Saudi Riyal</option>
            </select>
          </div>
        </div>

        <Input
          label="Address (Optional)"
          placeholder="42 Gulberg III, Lahore"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          error={fieldErrors.address}
          leftIcon={<MapPin className="h-4 w-4" />}
        />
      </div>

      <Button
        type="submit"
        variant="secondary"
        size="lg"
        className="w-full"
        isLoading={isSubmitting}
        disabled={effectiveSlugStatus === "taken" || !passwordReady}
      >
        Launch Restaurant Workspace
      </Button>

      <p className="text-center text-xs text-zinc-500">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-zinc-900 hover:underline underline-offset-2"
        >
          Sign in instead
        </Link>
      </p>
    </form>
  );
}
