"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useMarkFormClean } from "@/components/realtime/LiveFormBoundary";
import {
  Bell,
  CalendarClock,
  CreditCard,
  MessageSquareHeart,
  Printer,
  Save,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { SettingsBlock } from "./SettingsBlock";
import { cn } from "@/lib/utils";

export interface OperationsSettingsData {
  taxLabel: string | null;
  taxRegistrationNumber: string | null;
  receiptFooterNote: string | null;
  showWifiOnBill: boolean;
  reservationSlotMinutes: number;
  onlineBookingEnabled: boolean;
  waitlistEnabled: boolean;
  maxBookingPartySize: number;
  whatsappAlertPhone: string | null;
  alertNewOrder: boolean;
  alertWaiterCall: boolean;
  alertNewBooking: boolean;
  soundAlertsEnabled: boolean;
  acceptedPaymentMethods: string[];
  bankAccountTitle: string | null;
  bankIban: string | null;
  easypaisaNumber: string | null;
  jazzcashNumber: string | null;
  publicReviewsEnabled: boolean;
  reviewsPerPage: number;
}

const ALL_PAYMENT_METHODS = [
  { id: "CASH", label: "Cash" },
  { id: "CARD", label: "Card (Visa / Master)" },
  { id: "EASYPAISA", label: "EasyPaisa" },
  { id: "JAZZCASH", label: "JazzCash" },
  { id: "BANK_TRANSFER", label: "Bank Transfer / IBFT" },
  { id: "APPLE_PAY", label: "Apple Pay" },
  { id: "GOOGLE_PAY", label: "Google Pay" },
] as const;

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3">
      <div>
        <p className="text-xs font-semibold text-zinc-900">{label}</p>
        <p className="text-[11px] text-zinc-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer",
          checked ? "bg-amber-600" : "bg-zinc-300"
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform",
            checked ? "translate-x-6" : "translate-x-1"
          )}
        />
      </button>
    </div>
  );
}

export function OperationsSettingsPanels({
  initial,
}: {
  initial: OperationsSettingsData;
}) {
  const router = useRouter();
  const markClean = useMarkFormClean();
  const { toast } = useToast();

  // 1. Receipt & Printer
  const [taxLabel, setTaxLabel] = useState(initial.taxLabel ?? "Tax");
  const [taxRegistrationNumber, setTaxRegistrationNumber] = useState(
    initial.taxRegistrationNumber ?? ""
  );
  const [receiptFooterNote, setReceiptFooterNote] = useState(
    initial.receiptFooterNote ?? "Thank you for dining with us!"
  );
  const [showWifiOnBill, setShowWifiOnBill] = useState(initial.showWifiOnBill);

  // 2. Booking & Waitlist Rules
  const [reservationSlotMinutes, setReservationSlotMinutes] = useState(
    String(initial.reservationSlotMinutes || 90)
  );
  const [maxBookingPartySize, setMaxBookingPartySize] = useState(
    String(initial.maxBookingPartySize || 12)
  );
  const [onlineBookingEnabled, setOnlineBookingEnabled] = useState(
    initial.onlineBookingEnabled
  );
  const [waitlistEnabled, setWaitlistEnabled] = useState(
    initial.waitlistEnabled
  );

  // 3. WhatsApp & Sound Alerts
  const [whatsappAlertPhone, setWhatsappAlertPhone] = useState(
    initial.whatsappAlertPhone ?? ""
  );
  const [alertNewOrder, setAlertNewOrder] = useState(initial.alertNewOrder);
  const [alertWaiterCall, setAlertWaiterCall] = useState(
    initial.alertWaiterCall
  );
  const [alertNewBooking, setAlertNewBooking] = useState(
    initial.alertNewBooking
  );
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState(
    initial.soundAlertsEnabled
  );

  // 4. Payment Methods & Local Wallets
  const [acceptedPaymentMethods, setAcceptedPaymentMethods] = useState<string[]>(
    initial.acceptedPaymentMethods.length > 0
      ? initial.acceptedPaymentMethods
      : ["CARD", "CASH", "EASYPAISA", "JAZZCASH", "BANK_TRANSFER"]
  );
  const [bankAccountTitle, setBankAccountTitle] = useState(
    initial.bankAccountTitle ?? ""
  );
  const [bankIban, setBankIban] = useState(initial.bankIban ?? "");
  const [easypaisaNumber, setEasypaisaNumber] = useState(
    initial.easypaisaNumber ?? ""
  );
  const [jazzcashNumber, setJazzcashNumber] = useState(
    initial.jazzcashNumber ?? ""
  );

  // 5. Customer Reviews & Pagination
  const [publicReviewsEnabled, setPublicReviewsEnabled] = useState(
    initial.publicReviewsEnabled
  );
  const [reviewsPerPage, setReviewsPerPage] = useState(
    String(initial.reviewsPerPage || 6)
  );

  const [saving, setSaving] = useState(false);

  const toggleMethod = (id: string) => {
    setAcceptedPaymentMethods((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) {
          toast({
            variant: "error",
            title: "At least one payment method is required",
          });
          return prev;
        }
        return prev.filter((m) => m !== id);
      }
      return [...prev, id];
    });
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/restaurant/operations-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taxLabel: taxLabel.trim() || "Tax",
          taxRegistrationNumber: taxRegistrationNumber.trim(),
          receiptFooterNote: receiptFooterNote.trim(),
          showWifiOnBill,
          reservationSlotMinutes: Number(reservationSlotMinutes) || 90,
          maxBookingPartySize: Number(maxBookingPartySize) || 12,
          onlineBookingEnabled,
          waitlistEnabled,
          whatsappAlertPhone: whatsappAlertPhone.trim(),
          alertNewOrder,
          alertWaiterCall,
          alertNewBooking,
          soundAlertsEnabled,
          acceptedPaymentMethods,
          bankAccountTitle: bankAccountTitle.trim(),
          bankIban: bankIban.trim(),
          easypaisaNumber: easypaisaNumber.trim(),
          jazzcashNumber: jazzcashNumber.trim(),
          publicReviewsEnabled,
          reviewsPerPage: Number(reviewsPerPage) || 6,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save settings",
          description: body?.error?.message ?? "Please verify the fields.",
        });
        return;
      }

      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          "tableos_mute_notifications_v1",
          soundAlertsEnabled ? "0" : "1"
        );
      }

      toast({
        variant: "success",
        title: "Operations Settings Saved",
        description:
          "Thermal receipt, booking rules, WhatsApp alerts, and payment wallets updated.",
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
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      {/* 1. Receipt & 80mm Thermal Printer */}
      <SettingsBlock in="payments" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-3">
          <div className="flex items-center gap-2">
            <Printer className="h-4 w-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Receipt &amp; 80mm Thermal Printer Settings
              </h3>
              <p className="text-xs text-zinc-500">
                Customize tax labels, NTN/GST registration, and footer notes on 80mm Customer Bills.
              </p>
            </div>
          </div>
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            isLoading={saving}
            leftIcon={<Save className="h-3.5 w-3.5" />}
          >
            Save Operations Settings
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Custom Tax Label"
            value={taxLabel}
            onChange={(e) => setTaxLabel(e.target.value)}
            placeholder="GST 16% / VAT / Sales Tax"
          />
          <Input
            label="NTN / GST / Tax Registration #"
            value={taxRegistrationNumber}
            onChange={(e) => setTaxRegistrationNumber(e.target.value)}
            placeholder="NTN: 1234567-8"
          />
        </div>

        <Input
          label="Receipt Footer Message"
          value={receiptFooterNote}
          onChange={(e) => setReceiptFooterNote(e.target.value)}
          placeholder="Thank you for dining with us! Follow us @yourrestaurant"
        />

        <ToggleRow
          label="Print Guest Wi-Fi on Customer Bill"
          description="Include Wi-Fi SSID & password at the bottom of 80mm thermal receipts."
          checked={showWifiOnBill}
          onChange={setShowWifiOnBill}
        />
      </SettingsBlock>

      {/* 2. Booking & Waitlist Rules */}
      <SettingsBlock in="orders" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <CalendarClock className="h-4 w-4 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Booking &amp; Waitlist Rules
            </h3>
            <p className="text-xs text-zinc-500">
              Control table reservation overlap windows, max party size, and public booking availability.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="slot-duration"
              className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
            >
              Reservation Slot Duration
            </label>
            <select
              id="slot-duration"
              value={reservationSlotMinutes}
              onChange={(e) => setReservationSlotMinutes(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            >
              <option value="60">60 minutes (1 hour)</option>
              <option value="90">90 minutes (1.5 hours)</option>
              <option value="120">120 minutes (2 hours)</option>
              <option value="150">150 minutes (2.5 hours)</option>
              <option value="180">180 minutes (3 hours)</option>
            </select>
          </div>

          <Input
            label="Max Party Size Limit"
            type="number"
            min={1}
            max={50}
            value={maxBookingPartySize}
            onChange={(e) => setMaxBookingPartySize(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ToggleRow
            label="Online Table Reservations"
            description="Allow customers to book advance table reservations."
            checked={onlineBookingEnabled}
            onChange={setOnlineBookingEnabled}
          />
          <ToggleRow
            label="Live Walk-In Waitlist"
            description="Allow walk-in guests to join the live waitlist queue."
            checked={waitlistEnabled}
            onChange={setWaitlistEnabled}
          />
        </div>
      </SettingsBlock>

      {/* 3. WhatsApp & Sound Alert Preferences */}
      <SettingsBlock in="notifications" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <Bell className="h-4 w-4 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              WhatsApp &amp; Sound Alert Preferences
            </h3>
            <p className="text-xs text-zinc-500">
              Set your restaurant manager WhatsApp number and choose which real-time alerts trigger.
            </p>
          </div>
        </div>

        <Input
          label="Manager / Host Desk WhatsApp Alert Number"
          value={whatsappAlertPhone}
          onChange={(e) => setWhatsappAlertPhone(e.target.value)}
          placeholder="+923001234567"
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ToggleRow
            label="New Order WhatsApp Alert"
            description="Notify manager WhatsApp when a table places an order."
            checked={alertNewOrder}
            onChange={setAlertNewOrder}
          />
          <ToggleRow
            label="Waiter Call WhatsApp Alert"
            description="Notify manager WhatsApp when a guest requests assistance."
            checked={alertWaiterCall}
            onChange={setAlertWaiterCall}
          />
          <ToggleRow
            label="New Booking WhatsApp Alert"
            description="Notify manager WhatsApp on new reservation or waitlist entry."
            checked={alertNewBooking}
            onChange={setAlertNewBooking}
          />
          <ToggleRow
            label="Dashboard Sound Chimes"
            description="Play audio chime in Notification Bell for urgent alerts."
            checked={soundAlertsEnabled}
            onChange={setSoundAlertsEnabled}
          />
        </div>
        <div className="flex justify-end pt-2">
          <Button type="submit" variant="secondary" isLoading={saving} leftIcon={<Save className="h-4 w-4" />}>
            Save Operations Settings
          </Button>
        </div>
      </SettingsBlock>

      {/* 4. Payment Methods & Local Wallets */}
      <SettingsBlock in="payments" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <CreditCard className="h-4 w-4 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Payment Methods &amp; Local Wallets
            </h3>
            <p className="text-xs text-zinc-500">
              Enable accepted payment methods and add your Bank IBAN, EasyPaisa, or JazzCash details for guest checkout.
            </p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600">
            Accepted Payment Methods
          </p>
          <div className="flex flex-wrap gap-2">
            {ALL_PAYMENT_METHODS.map((pm) => {
              const active = acceptedPaymentMethods.includes(pm.id);
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => toggleMethod(pm.id)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-amber-500 bg-amber-50 text-amber-900"
                      : "border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50"
                  )}
                >
                  {active ? "✓ " : ""}
                  {pm.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Bank Account Title"
            value={bankAccountTitle}
            onChange={(e) => setBankAccountTitle(e.target.value)}
            placeholder="Bistro Kitchen Pvt Ltd"
          />
          <Input
            label="Bank IBAN / Account #"
            value={bankIban}
            onChange={(e) => setBankIban(e.target.value)}
            placeholder="PK36MEZN000211010..."
          />
          <Input
            label="EasyPaisa Account Number"
            value={easypaisaNumber}
            onChange={(e) => setEasypaisaNumber(e.target.value)}
            placeholder="0345 1234567"
          />
          <Input
            label="JazzCash Account Number"
            value={jazzcashNumber}
            onChange={(e) => setJazzcashNumber(e.target.value)}
            placeholder="0300 1234567"
          />
        </div>

        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            variant="secondary"
            isLoading={saving}
            leftIcon={<Save className="h-4 w-4" />}
          >
            Save Operations Settings
          </Button>
        </div>
      </SettingsBlock>

      {/* 5. Customer Reviews & Pagination */}
      <SettingsBlock in="orders" className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <MessageSquareHeart className="h-4 w-4 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Customer Reviews &amp; Pagination
            </h3>
            <p className="text-xs text-zinc-500">
              Control whether public review buttons are visible to customers and how many reviews show per page.
            </p>
          </div>
        </div>

        <ToggleRow
          label="Show Public Reviews to Customers"
          description="Show the Reviews button on Booking & Guest Feedback pages and allow viewing /reviews/[slug]."
          checked={publicReviewsEnabled}
          onChange={setPublicReviewsEnabled}
        />

        <div className="space-y-1.5 sm:max-w-xs">
          <label
            htmlFor="reviews-per-page"
            className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
          >
            List Pagination (Reviews &amp; Customers per Page)
          </label>
          <select
            id="reviews-per-page"
            value={reviewsPerPage}
            onChange={(e) => setReviewsPerPage(e.target.value)}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
          >
            <option value="4">4 items per page</option>
            <option value="6">6 items per page</option>
            <option value="8">8 items per page</option>
            <option value="10">10 items per page</option>
            <option value="12">12 items per page</option>
            <option value="20">20 items per page</option>
            <option value="50">50 items per page (High limit)</option>
          </select>
        </div>

        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            variant="secondary"
            isLoading={saving}
            leftIcon={<Save className="h-4 w-4" />}
          >
            Save Operations Settings
          </Button>
        </div>
      </SettingsBlock>
    </form>
  );
}
