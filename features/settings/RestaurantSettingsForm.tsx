"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMarkFormClean } from "@/components/realtime/LiveFormBoundary";
import {
  Building2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Percent,
  Save,
  Wifi,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { SettingsBlock } from "./SettingsBlock";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import {
  MultiImageUploadField,
  type GuideImageItem,
} from "@/components/ui/MultiImageUploadField";
import { useToast } from "@/components/ui/ToastProvider";

const DAYS_OF_WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const FALLBACK_TIMEZONES = [
  "Asia/Karachi",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Kolkata",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
];

function parseDaysList(raw: string): string[] {
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized.includes("mon - sun") || normalized.includes("daily")) {
    return [...DAYS_OF_WEEK];
  }
  return DAYS_OF_WEEK.filter((d) => normalized.includes(d.toLowerCase()));
}

export interface RestaurantSettingsData {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  guestGuideImages?: unknown;
  currency: string;
  timezone: string;
  openingTime: string | null;
  closingTime: string | null;
  openingDays: string | null;
  wifiSsid: string | null;
  wifiPassword: string | null;
  taxRate: number;
  serviceChargeRate: number;
  subscriptionTier: string;
  subscriptionStatus: string;
}

export function RestaurantSettingsForm({
  initialSettings,
}: {
  initialSettings: RestaurantSettingsData;
}) {
  const router = useRouter();
  const markClean = useMarkFormClean();
  const { toast } = useToast();

  const [name, setName] = useState(initialSettings.name);
  const [description, setDescription] = useState(
    initialSettings.description ?? ""
  );
  const [phone, setPhone] = useState(initialSettings.phone ?? "");
  const [email, setEmail] = useState(initialSettings.email ?? "");
  const [address, setAddress] = useState(initialSettings.address ?? "");
  const [logoUrl, setLogoUrl] = useState(initialSettings.logoUrl ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(
    initialSettings.coverImageUrl ?? ""
  );
  const [guestGuideImages, setGuestGuideImages] = useState<GuideImageItem[]>(
    () =>
      Array.isArray(initialSettings.guestGuideImages)
        ? (initialSettings.guestGuideImages as GuideImageItem[]).filter(
            (img) => img && typeof img.url === "string" && img.url
          )
        : []
  );
  const [currency, setCurrency] = useState(initialSettings.currency);
  const [timezone, setTimezone] = useState(initialSettings.timezone);
  const [openingTime, setOpeningTime] = useState(
    initialSettings.openingTime ?? "11:00"
  );
  const [closingTime, setClosingTime] = useState(
    initialSettings.closingTime ?? "23:00"
  );
  const [openingDays, setOpeningDays] = useState(
    initialSettings.openingDays ?? "Mon - Sun"
  );
  const [wifiSsid, setWifiSsid] = useState(initialSettings.wifiSsid ?? "");
  const [wifiPassword, setWifiPassword] = useState(
    initialSettings.wifiPassword ?? ""
  );
  const [showWifiPass, setShowWifiPass] = useState(false);
  const [daysOpen, setDaysOpen] = useState(false);
  const [tzOpen, setTzOpen] = useState(false);
  const [tzSearch, setTzSearch] = useState("");
  const timezoneOptions = useMemo(() => {
    try {
      const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] })
        .supportedValuesOf?.("timeZone");
      if (Array.isArray(supported) && supported.length > 0) {
        return supported;
      }
    } catch {
      // Fallback
    }
    return FALLBACK_TIMEZONES;
  }, []);
  const filteredTimezones = useMemo(() => {
    const q = tzSearch.trim().toLowerCase();
    const list = q
      ? timezoneOptions.filter((tz) => tz.toLowerCase().includes(q))
      : timezoneOptions;
    return list.slice(0, 60);
  }, [timezoneOptions, tzSearch]);
  const selectedDays = useMemo(() => parseDaysList(openingDays), [openingDays]);
  const toggleDay = (day: string) => {
    const next = selectedDays.includes(day)
      ? selectedDays.filter((d) => d !== day)
      : DAYS_OF_WEEK.filter((d) => selectedDays.includes(d) || d === day);
    setOpeningDays(
      next.length === 7 ? "Mon - Sun" : next.length === 0 ? "Closed" : next.join(", ")
    );
  };
  const [taxRate, setTaxRate] = useState(String(initialSettings.taxRate));
  const [serviceChargeRate, setServiceChargeRate] = useState(
    String(initialSettings.serviceChargeRate)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setFieldErrors({});

    try {
      const res = await fetch("/api/restaurant/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          phone,
          email,
          address,
          logoUrl,
          coverImageUrl,
          guestGuideImages,
          currency,
          timezone,
          openingTime,
          closingTime,
          openingDays,
          wifiSsid,
          wifiPassword,
          taxRate: Number(taxRate) || 0,
          serviceChargeRate: Number(serviceChargeRate) || 0,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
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
          title: "Could not save settings",
          description: body?.error?.message ?? "Please verify the form fields.",
        });
        return;
      }

      toast({
        variant: "success",
        title: "Settings updated",
        description: "Workspace profile, taxes, and Wi-Fi credentials saved.",
      });
      markClean();
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to save settings right now.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-4xl space-y-6 [&_input]:h-9 [&_input]:px-3 [&_input]:text-xs"
    >
      {/* Header banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-zinc-900">
              Restaurant Settings
            </h2>
            <Badge variant="success">{initialSettings.subscriptionTier}</Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Menu URL:{" "}
            <span className="font-mono font-medium text-zinc-800">
              /r/{initialSettings.slug}
            </span>
          </p>
        </div>
        <Button
          type="submit"
          variant="secondary"
          isLoading={isSaving}
          leftIcon={<Save className="h-4 w-4" />}
        >
          Save Changes
        </Button>
      </div>

      {/* Branding & Profile */}
      <SettingsBlock in="general" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Building2 className="h-4 w-4 shrink-0 text-amber-700" />
          <h3 className="text-sm font-bold text-zinc-900">
            Profile &amp; Branding
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Restaurant Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fieldErrors.name}
            required
          />
          <Input
            label="Contact Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            placeholder="hello@bistro.com"
          />
          <Input
            label="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldErrors.phone}
            placeholder="+92 300 1234567"
          />
          <Input
            label="Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            error={fieldErrors.address}
            placeholder="42 Gulberg III, Lahore"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="restaurant-desc"
            className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
          >
            Short Description
          </label>
          <textarea
            id="restaurant-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Artisanal wood-fired kitchen and specialty coffee bar..."
            className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ImageUploadField
            label="Restaurant Logo (Optional)"
            value={logoUrl}
            onChange={setLogoUrl}
            folder="branding"
            error={fieldErrors.logoUrl}
            placeholder="https://... or upload logo"
          />
          <ImageUploadField
            label="Cover Banner (Optional)"
            value={coverImageUrl}
            onChange={setCoverImageUrl}
            folder="branding"
            error={fieldErrors.coverImageUrl}
            placeholder="https://... or upload banner"
          />
        </div>

        <MultiImageUploadField
          label="Guest Guide Visuals (Unlimited Pics)"
          helperText="Upload as many visual guide images (e.g. GPT-generated instructions) as you like. Guests will see them when they tap the Guide button on their QR Table menu."
          value={guestGuideImages}
          onChange={setGuestGuideImages}
          folder="general"
        />
      </SettingsBlock>

      {/* Restaurant Timings / Operating Hours */}
      <SettingsBlock in="general" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Clock className="h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Restaurant Timings &amp; Operating Hours
            </h3>
            <p className="text-xs text-zinc-500">
              Displayed on your Public Booking page, Guest QR Menu, printed bills, and AI Assistant.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Opening Time"
            type="time"
            value={openingTime}
            onChange={(e) => setOpeningTime(e.target.value)}
            error={fieldErrors.openingTime}
          />
          <Input
            label="Closing Time"
            type="time"
            value={closingTime}
            onChange={(e) => setClosingTime(e.target.value)}
            error={fieldErrors.closingTime}
          />
          <div className="relative space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Open Days
            </label>
            <button
              type="button"
              onClick={() => setDaysOpen((p) => !p)}
              className="flex h-9 w-full items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 hover:border-zinc-400 cursor-pointer"
            >
              <span className="truncate">{openingDays || "Select days"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            </button>
            {daysOpen && (
              <div className="absolute right-0 z-20 mt-1 w-full rounded-xl border border-zinc-200 bg-white p-2 shadow-lg space-y-1">
                {DAYS_OF_WEEK.map((day) => {
                  const active = selectedDays.includes(day);
                  return (
                    <label
                      key={day}
                      className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleDay(day)}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      <span>{day}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </SettingsBlock>

      {/* Guest Wi-Fi */}
      <SettingsBlock in="general" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Wifi className="h-4 w-4 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Guest Wi-Fi Access
            </h3>
            <p className="text-xs text-zinc-500">
              Shown inside the customer QR menu so seated guests can connect in
              one tap.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Wi-Fi Network Name (SSID)"
            value={wifiSsid}
            onChange={(e) => setWifiSsid(e.target.value)}
            error={fieldErrors.wifiSsid}
            placeholder="Bistro_Guest_5G"
          />
          <Input
            label="Wi-Fi Password"
            type={showWifiPass ? "text" : "password"}
            value={wifiPassword}
            onChange={(e) => setWifiPassword(e.target.value)}
            error={fieldErrors.wifiPassword}
            placeholder="Welcome2Table"
            rightElement={
              <button
                type="button"
                onClick={() => setShowWifiPass((p) => !p)}
                className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
                aria-label={showWifiPass ? "Hide Wi-Fi password" : "Show Wi-Fi password"}
              >
                {showWifiPass ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            }
          />
        </div>
      </SettingsBlock>

      {/* Currency, Tax & Service Charge */}
      <SettingsBlock in="payments" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Percent className="h-4 w-4 text-amber-700" />
          <h3 className="text-sm font-bold text-zinc-900">
            Billing, Currency & Locale
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-currency"
              className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
            >
              Currency
            </label>
            <select
              id="settings-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            >
              <option value="USD">USD ($)</option>
              <option value="PKR">PKR (Rs)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="AED">AED</option>
              <option value="SAR">SAR</option>
            </select>
          </div>

          <div className="relative space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Timezone
            </label>
            <button
              type="button"
              onClick={() => setTzOpen((p) => !p)}
              className="flex h-9 w-full items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 hover:border-zinc-400 cursor-pointer"
            >
              <span className="truncate">{timezone || "Select timezone"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            </button>
            {tzOpen && (
              <div className="absolute left-0 z-20 mt-1 w-full min-w-[220px] rounded-xl border border-zinc-200 bg-white p-2 shadow-lg space-y-1.5">
                <input
                  type="text"
                  value={tzSearch}
                  onChange={(e) => setTzSearch(e.target.value)}
                  placeholder="Search timezone (e.g. Karachi)..."
                  className="h-8 w-full rounded-lg border border-zinc-200 px-2.5 text-xs outline-none focus:border-zinc-900"
                />
                <div className="max-h-44 overflow-y-auto space-y-0.5">
                  {filteredTimezones.map((tz) => (
                    <button
                      key={tz}
                      type="button"
                      onClick={() => {
                        setTimezone(tz);
                        setTzOpen(false);
                        setTzSearch("");
                      }}
                      className="block w-full rounded-lg px-2 py-1.5 text-left text-xs text-zinc-800 hover:bg-amber-50 hover:text-amber-900 cursor-pointer"
                    >
                      {tz}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {fieldErrors.timezone && (
              <p className="text-[11px] font-medium text-rose-600">
                {fieldErrors.timezone}
              </p>
            )}
          </div>
          <Input
            label="Tax Rate (%)"
            type="number"
            min="0"
            max="50"
            step="0.01"
            value={taxRate}
            onChange={(e) => setTaxRate(e.target.value)}
            error={fieldErrors.taxRate}
          />
          <Input
            label="Service Charge (%)"
            type="number"
            min="0"
            max="50"
            step="0.01"
            value={serviceChargeRate}
            onChange={(e) => setServiceChargeRate(e.target.value)}
            error={fieldErrors.serviceChargeRate}
          />
        </div>
      </SettingsBlock>
    </form>
  );
}
