"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Clock,
  Eye,
  EyeOff,
  Percent,
  Save,
  Wifi,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import {
  MultiImageUploadField,
  type GuideImageItem,
} from "@/components/ui/MultiImageUploadField";
import { useToast } from "@/components/ui/ToastProvider";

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
    <form onSubmit={handleSubmit} className="mx-auto max-w-4xl space-y-6">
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
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Building2 className="h-4 w-4 text-amber-700" />
          <h3 className="text-sm font-bold text-zinc-900">
            Profile & Branding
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
      </section>

      {/* Restaurant Timings / Operating Hours */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Clock className="h-4 w-4 text-amber-700" />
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
          <Input
            label="Open Days"
            value={openingDays}
            onChange={(e) => setOpeningDays(e.target.value)}
            error={fieldErrors.openingDays}
            placeholder="Mon - Sun"
          />
        </div>
      </section>

      {/* Guest Wi-Fi */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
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
      </section>

      {/* Currency, Tax & Service Charge */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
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

          <Input
            label="Timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            error={fieldErrors.timezone}
            placeholder="Asia/Karachi"
            required
          />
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
      </section>
    </form>
  );
}
