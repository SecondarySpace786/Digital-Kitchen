"use client";

import { sizedImage } from "@/lib/image-url";
import { exitMotion } from "@/components/motion/exitMotion";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { resolveEmail } from "@/lib/email-address";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CountryCode } from "libphonenumber-js";
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  HelpCircle,
  MapPin,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  Utensils,
  X,
} from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { Button } from "@/components/ui/Button";
import { PUBLIC_DELIVERY_GUIDE } from "@/config/system-guides";
import {
  InternationalPhoneInput,
  normalizePhoneToE164,
} from "@/components/ui/InternationalPhoneInput";
import { useToast } from "@/components/ui/ToastProvider";
import {
  formatRestaurantTimings,
  isRestaurantOpenNow,
} from "@/lib/restaurant-hours";
import { newRequestId } from "@/features/guest/parts";
import { useStored } from "@/features/guest/useStored";
import { EARLIER_ARRIVED, nextSending, NOT_SENDING, withoutOrdered, type EarlierOrder, type Sending } from "@/lib/cx/unconfirmed-send";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { OfferPicker, OfferRows } from "@/features/rewards/OfferPicker";
import { HappyHourNote, RewardsView } from "@/features/rewards/RewardsView";
import { isOfferChange, useOfferChoice, useOfferQuote } from "@/features/rewards/useOffers";
import { isMember, useRewards } from "@/features/rewards/useRewards";
import { IdentityPanel } from "@/features/identity/IdentityPanel";
import { cn, formatCurrency } from "@/lib/utils";
import { translator } from "@/lib/cx/i18n";
import { useFetched } from "@/features/complaints/request";
import type { currentIdentity } from "@/services/cx/public-identity.service";
import type { getPublicDeliveryMenu } from "@/services/public-delivery.service";

import { CheckoutForm } from "./public/CheckoutForm";
import { FindOrder } from "./public/FindOrder";
import { LanguagePicker, useGuestLanguage } from "./public/language";

type PublicDeliveryData = Awaited<ReturnType<typeof getPublicDeliveryMenu>>;
type MenuItemRow = PublicDeliveryData["items"][number];

const EMPTY_CART: CartLine[] = [];

interface CartLine {
  key: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  variantId: string | null;
  variantName: string | null;
  modifierIds: string[];
  modifierNames: string[];
  notes: string;
}

interface OrderConfirmation {
  orderId: string;
  orderNumber: string;
  deliveryCode: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentMethod: string;
  estimatedMinutes: number;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number }>;
  trackingPath: string;
  lateConfirmation?: boolean;
}

export function PublicDeliveryPage({
  initialData,
}: {
  initialData: PublicDeliveryData;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [liveData, setLiveData] = useState<PublicDeliveryData>(initialData);
  const { restaurant, deliverySettings, categories, items } = liveData;
  const currency = restaurant.currency;
  const { live } = deliverySettings;
  const guestLanguage = useGuestLanguage(restaurant.slug);
  // The old checkout has English texts only.
  const language = live ? guestLanguage : { ...guestLanguage, lang: "en" as const, t: translator("en"), dir: "ltr" as const };
  const { t, lang, dir } = language;

  const [refreshing, setRefreshing] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [trackCode, setTrackCode] = useState("");
  const [trackingLookup, setTrackingLookup] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);

  const refreshMenu = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const [res] = await Promise.all([
          fetch(
            `/api/public/r/${initialData.restaurant.slug}/delivery?t=${Date.now()}`,
            { cache: "no-store" }
          ),
          silent ? Promise.resolve() : new Promise((r) => setTimeout(r, 400)),
        ]);
        if (res.ok) {
          const fresh = (await res.json()) as PublicDeliveryData;
          setLiveData(fresh);
          if (!silent) {
            toast({ variant: "success", title: "Menu & delivery status refreshed" });
          }
        }
      } catch {
        if (!silent) {
          toast({ variant: "error", title: "Could not refresh menu" });
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [initialData.restaurant.slug, toast]
  );

  useLiveData(TOPICS.publicMenu, () => refreshMenu(true));

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = trackCode.trim();
    if (!code) return;
    setTrackError(null);
    setTrackingLookup(true);
    try {
      const res = await fetch(
        `/api/public/delivery/track/${encodeURIComponent(code)}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        setTrackError(`No delivery order found for "${code}".`);
        return;
      }
      const data = await res.json();
      if (data?.restaurant?.slug && data.restaurant.slug !== restaurant.slug) {
        setTrackError(`No delivery order found for "${code}" in this restaurant.`);
        return;
      }
      router.push(`/delivery/track/${encodeURIComponent(code)}`);
    } catch {
      setTrackError("Unable to check tracking status right now.");
    } finally {
      setTrackingLookup(false);
    }
  };

  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [storedCart, setCart] = useStored<CartLine[]>(`tableos_delivery_cart_${initialData.restaurant.slug}`, EMPTY_CART);
  // Dishes that left the menu since the last visit cannot be ordered any more, and prices follow the menu.
  const cart = useMemo(() => storedCart.flatMap((line) => {
    const item = items.find((i) => i.id === line.menuItemId);
    const variant = item?.variants.find((v) => v.id === line.variantId);
    const mods = item?.modifiers.filter((m) => line.modifierIds.includes(m.id)) ?? [];
    if (!item || (line.variantId && !variant) || mods.length !== line.modifierIds.length) return [];
    return [{ ...line, unitPrice: item.basePrice + (variant?.priceDelta ?? 0) + mods.reduce((sum, m) => sum + m.priceDelta, 0) }];
  }), [storedCart, items]);
  const [cartOpen, setCartOpen] = useState(false);

  // Rewards and offers
  const words = { t, lang, money: (amount: number) => formatCurrency(amount, currency) };
  const [signIns, setSignIns] = useState(0);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const rewards = useRewards(restaurant.slug, String(signIns), words);
  const offers = useOfferChoice(rewards);
  const [invite, setInvite] = useStored<string>(`tableos_invite_${restaurant.slug}`, "");
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase();
    if (code && /^[A-Z0-9-]{4,20}$/.test(code)) setInvite(code);
  }, [setInvite]);
  const invitation = rewards.data?.program.referral && !isMember(rewards.data.me) ? invite : "";
  const { data: known } = useFetched<Awaited<ReturnType<typeof currentIdentity>>>(live ? `/api/public/r/${restaurant.slug}/identity?v=${signIns}` : null, []);
  const identity = known?.identity;
  const identityPanel = <IdentityPanel slug={restaurant.slug} t={t} onChange={() => setSignIns((n) => n + 1)} />;

  // Customize Item Modal
  const [customizingItem, setCustomizingItem] = useState<MenuItemRow | null>(
    null
  );
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    null
  );
  const [selectedModifierIds, setSelectedModifierIds] = useState<string[]>([]);
  const [itemNotes, setItemNotes] = useState("");
  const [itemQty, setItemQty] = useState(1);

  // Checkout Form
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("PK");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [customerEmail, setCustomerEmail] = useState("");
  const [houseNumber, setHouseNumber] = useState("");
  const [street, setStreet] = useState("");
  const [area, setArea] = useState(
    deliverySettings.areaFees[0]?.area ?? ""
  );
  const [city, setCity] = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD">("CASH");
  const [submitting, setSubmitting] = useState(false);
  /** Kept until an order is saved, also across a reload, so a repeated tap cannot place a second one. */
  const [sending, setSending] = useStored<Sending>(`tableos_delivery_send_${initialData.restaurant.slug}`, NOT_SENDING);
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(
    null
  );

  const timingsLabel = formatRestaurantTimings(restaurant);
  const openNow = isRestaurantOpenNow(
    restaurant.openingTime,
    restaurant.closingTime
  );

  const featuredItems = useMemo(
    () => items.filter((i) => i.isFeatured),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== "ALL" && item.categoryId !== selectedCategory) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.description ?? ""} ${item.categoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedCategory, search]);

  const openCustomizeModal = (item: MenuItemRow) => {
    setCustomizingItem(item);
    const defVariant =
      item.variants.find((v) => v.isDefault) ?? item.variants[0] ?? null;
    setSelectedVariantId(defVariant?.id ?? null);
    setSelectedModifierIds([]);
    setItemNotes("");
    setItemQty(1);
  };

  const quickAddItem = (item: MenuItemRow) => {
    if (item.variants.length > 0 || item.modifiers.length > 0) {
      openCustomizeModal(item);
      return;
    }
    const key = `${item.id}::plain`;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) =>
          c.key === key ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          key,
          menuItemId: item.id,
          name: item.name,
          unitPrice: item.basePrice,
          quantity: 1,
          variantId: null,
          variantName: null,
          modifierIds: [],
          modifierNames: [],
          notes: "",
        },
      ];
    });
    toast({
      variant: "success",
      title: `Added ${item.name} to cart`,
    });
  };

  const confirmCustomItem = () => {
    if (!customizingItem) return;
    const variant = customizingItem.variants.find(
      (v) => v.id === selectedVariantId
    );
    const mods = customizingItem.modifiers.filter((m) =>
      selectedModifierIds.includes(m.id)
    );
    const unitPrice =
      customizingItem.basePrice +
      (variant?.priceDelta ?? 0) +
      mods.reduce((s, m) => s + m.priceDelta, 0);
    const key = `${customizingItem.id}::${variant?.id ?? "none"}::${mods
      .map((m) => m.id)
      .sort()
      .join(",")}::${itemNotes.trim()}`;

    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) =>
          c.key === key ? { ...c, quantity: c.quantity + itemQty } : c
        );
      }
      return [
        ...prev,
        {
          key,
          menuItemId: customizingItem.id,
          name: customizingItem.name,
          unitPrice,
          quantity: itemQty,
          variantId: variant?.id ?? null,
          variantName: variant?.name ?? null,
          modifierIds: mods.map((m) => m.id),
          modifierNames: mods.map((m) => m.name),
          notes: itemNotes.trim(),
        },
      ];
    });
    toast({
      variant: "success",
      title: `Added ${itemQty}× ${customizingItem.name}`,
    });
    setCustomizingItem(null);
  };

  const subtotal = useMemo(
    () =>
      Number(
        cart
          .reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
          .toFixed(2)
      ),
    [cart]
  );

  const matchedAreaFee = useMemo(() => {
    const trimmed = area.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      deliverySettings.areaFees.find((a) => a.area.toLowerCase() === trimmed) ??
      null
    );
  }, [area, deliverySettings.areaFees]);

  const deliveryFee = useMemo(() => {
    if (cart.length === 0) return 0;
    const baseFee = matchedAreaFee
      ? matchedAreaFee.fee
      : deliverySettings.defaultFee;
    if (
      deliverySettings.freeDeliveryThreshold !== null &&
      subtotal >= deliverySettings.freeDeliveryThreshold
    ) {
      return 0;
    }
    return baseFee;
  }, [cart.length, matchedAreaFee, deliverySettings, subtotal]);

  const offerQuote = useOfferQuote(restaurant.slug, words, {
    on: !live && !!rewards.data, channel: "DELIVERY", items: cart, deliveryFee, choice: offers.choice, version: rewards.data,
  });
  const { quote } = offerQuote;
  const plainTax = Number(((subtotal * restaurant.taxRate) / 100).toFixed(2));
  const bill = quote ?? { subtotal, taxAmount: plainTax, deliveryFee, totalAmount: Number((subtotal + plainTax + deliveryFee).toFixed(2)) };
  const grandTotal = bill.totalAmount;
  const totalCount = cart.reduce((s, c) => s + c.quantity, 0);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const normalizedPhone = normalizePhoneToE164(customerPhone, phoneCountry);
    if (!normalizedPhone) {
      const msg =
        "Please enter a valid phone number (e.g. 0340 1234567 for Pakistan).";
      setPhoneError(msg);
      toast({
        variant: "error",
        title: "Invalid phone number",
        description: msg,
      });
      return;
    }
    setPhoneError(null);

    if (
      deliverySettings.minOrderAmount > 0 &&
      subtotal < deliverySettings.minOrderAmount
    ) {
      toast({
        variant: "error",
        title: "Minimum order not met",
        description: `Minimum delivery order is ${formatCurrency(
          deliverySettings.minOrderAmount,
          currency
        )}.`,
      });
      return;
    }

    const next = nextSending(sending, JSON.stringify([cart, offers.choice]), newRequestId);
    setSending(next);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/r/${restaurant.slug}/delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: normalizedPhone,
          customerEmail: resolveEmail(customerEmail),
          houseNumber: houseNumber.trim(),
          street: street.trim(),
          area: area.trim(),
          city: city.trim(),
          deliveryInstructions: deliveryInstructions.trim(),
          paymentMethod,
          ...offers.choice,
          ...(quote ? { expectedDiscount: quote.discount } : {}),
          requestId: next.id,
          unconfirmedIds: next.earlier,
          items: cart.map((c) => ({
            menuItemId: c.menuItemId,
            quantity: c.quantity,
            variantId: c.variantId,
            modifierIds: c.modifierIds,
            notes: c.notes,
          })),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        if (isOfferChange(payload?.error?.details)) {
          toast({ variant: "warning", title: "Please check the new total", description: payload.error.message });
          offerQuote.retry();
          await rewards.refresh();
          return;
        }
        if (payload?.error?.code === EARLIER_ARRIVED) {
          const earlier = payload.error.details as EarlierOrder;
          setSending(NOT_SENDING);
          setCart(withoutOrdered(cart, earlier.items));
          toast({ variant: "warning", title: t("earlierArrived", { n: earlier.orderNumber }) });
          return;
        }
        toast({
          variant: "error",
          title: "Could not place order",
          description:
            payload?.error?.message ?? "Please check your delivery details.",
        });
        return;
      }

      setSending(NOT_SENDING);

      if (paymentMethod === "CARD" && payload?.orderId) {
        try {
          const checkoutRes = await fetch("/api/payments/checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderId: payload.orderId }),
          });
          const checkoutData = await checkoutRes.json();
          if (checkoutRes.ok && checkoutData?.checkoutUrl) {
            setCart([]);
            offers.clear();
            setCartOpen(false);
            window.location.href = checkoutData.checkoutUrl as string;
            return;
          }
          toast({
            variant: "error",
            title: "Online checkout unavailable",
            description:
              checkoutData?.error?.message ??
              "Order created, but online payment redirect failed. You can retry from tracking.",
          });
        } catch {
          toast({
            variant: "error",
            title: "Payment redirect error",
            description:
              "Order created. Please complete payment from your order tracking page.",
          });
        }
      }

      setConfirmation(payload as OrderConfirmation);
      setCart([]);
      offers.clear();
      setCartOpen(false);
      toast({
        variant: "success",
        title: `Order ${payload.orderNumber} Placed!`,
        description: "You can track your live delivery status below.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to place delivery order right now.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="min-h-screen bg-[#f8f7f4] px-4 py-8 text-zinc-900">
        <div className="mx-auto max-w-xl space-y-5 rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                {confirmation.lateConfirmation ? "Order Received" : "Delivery Order Confirmed"}
              </p>
              <h1 className="text-xl font-extrabold text-zinc-900">
                {confirmation.orderNumber} ({confirmation.deliveryCode})
              </h1>
            </div>
          </div>

          {confirmation.lateConfirmation && (
            <p role="status" className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs font-semibold text-sky-900">
              The restaurant has an internet problem right now. Your order is saved and waits for its confirmation, so it may take longer. Please do not order again.
            </p>
          )}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs space-y-1">
            <p className="font-bold text-amber-950">
              Tracking Number:{" "}
              <span className="font-mono text-amber-800">
                {confirmation.deliveryCode}
              </span>{" "}
              (or <span className="font-mono">{confirmation.orderNumber}</span>)
            </p>
            <p className="font-semibold text-amber-950">
              Estimated Delivery: ~{confirmation.estimatedMinutes} minutes
            </p>
            <p className="text-amber-900">
              Delivering to: {confirmation.deliveryAddress}
            </p>
            <p className="text-amber-900">
              Customer: {confirmation.customerName} ·{" "}
              {confirmation.customerPhone}
            </p>
            <p className="text-amber-900">
              Payment:{" "}
              {confirmation.paymentMethod === "CASH"
                ? "Cash on Delivery"
                : confirmation.paymentMethod}
            </p>
          </div>

          <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 px-4 text-xs">
            {confirmation.items.map((i) => (
              <div key={i.id} className="flex justify-between py-2.5">
                <span className="font-medium text-zinc-800">
                  {i.quantity}× {i.name}
                </span>
                <span className="font-bold text-zinc-900">
                  {formatCurrency(i.unitPrice * i.quantity, currency)}
                </span>
              </div>
            ))}
            <div className="flex justify-between py-2 text-zinc-600">
              <span>Delivery Fee</span>
              <span>{formatCurrency(confirmation.deliveryFee, currency)}</span>
            </div>
            {confirmation.discountAmount > 0 && (
              <div className="flex justify-between py-2 text-emerald-700">
                <span>Discount</span>
                <span>-{formatCurrency(confirmation.discountAmount, currency)}</span>
              </div>
            )}
            {confirmation.taxAmount > 0 && (
              <div className="flex justify-between py-2 text-zinc-600">
                <span>Tax</span>
                <span>{formatCurrency(confirmation.taxAmount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between py-3 text-sm font-extrabold text-zinc-900">
              <span>Total</span>
              <span>{formatCurrency(confirmation.totalAmount, currency)}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href={confirmation.trackingPath}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-bold text-amber-400 hover:bg-zinc-800 transition-colors"
            >
              <Truck className="h-4 w-4" />
              Track Live Delivery
            </Link>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              Order More
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div dir={dir} lang={lang === "ur" ? "ur" : "en"} className="min-h-screen bg-[#f8f7f4] pb-28 text-zinc-900">
      <div className="mx-auto max-w-5xl px-4 py-6 space-y-6">
        {/* Restaurant Header */}
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              {restaurant.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={sizedImage(restaurant.logoUrl, 160)}
                  alt={restaurant.name}
                  className="h-14 w-14 rounded-2xl border border-zinc-200 object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-amber-400">
                  <Truck className="h-6 w-6" />
                </div>
              )}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                  {t("dvOnlineFood")}
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">
                  {restaurant.name}
                </h1>
                {restaurant.description && (
                  <p className="mt-0.5 text-xs text-zinc-600">
                    {restaurant.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {live && <LanguagePicker language={language} />}
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                title="Page Guide (English / Roman Urdu)"
              >
                <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                {t("guide")}
              </button>
              <Button
                size="sm"
                variant="outline"
                disabled={refreshing}
                onClick={() => void refreshMenu(false)}
                leftIcon={
                  <RefreshCw
                    className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
                  />
                }
              >
                {t("refresh")}
              </Button>
              <Link
                href={`/book/${restaurant.slug}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
              >
                <CalendarCheck className="h-3.5 w-3.5 text-amber-600" />
                {t("dvBookTable")}
              </Link>
              {!rewards.off && (
                <button
                  type="button"
                  onClick={() => setRewardsOpen(true)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <Gift className="h-3.5 w-3.5" />
                  Rewards{isMember(rewards.data?.me ?? null) ? ` (${rewards.data!.me!.points.toLocaleString()})` : ""}
                </button>
              )}
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-zinc-900 px-3.5 text-xs font-bold text-amber-400 hover:bg-zinc-800 cursor-pointer"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Cart ({totalCount})
              </button>
            </div>
          </div>

          {/* Address, Phone & Dedicated Timings Row */}
          {(restaurant.address || restaurant.phone) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500">
              {restaurant.address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    restaurant.address
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-amber-700 hover:underline"
                >
                  <MapPin className="h-3.5 w-3.5 text-amber-600" />
                  {restaurant.address}
                </a>
              )}
              {restaurant.phone && (
                <a
                  href={`tel:${restaurant.phone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex items-center gap-1 hover:text-amber-700 hover:underline"
                >
                  <Phone className="h-3.5 w-3.5 text-amber-600" />
                  {restaurant.phone}
                </a>
              )}
            </div>
          )}

          {timingsLabel && (
            <div className="mt-2 flex items-center gap-2 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                {timingsLabel}
              </span>
              {openNow !== null && (
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                    openNow
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-700"
                  )}
                >
                  {openNow ? t("dvOpenNow") : t("closed")}
                </span>
              )}
            </div>
          )}

          {/* Delivery Info Strip */}
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs">
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                deliverySettings.isEnabled
                  ? "bg-emerald-600 text-white"
                  : "bg-rose-600 text-white"
              )}
            >
              {deliverySettings.isEnabled
                ? t("dvAvailable")
                : t("dvPaused")}
            </span>
            <span className="font-semibold text-amber-950">
              {t("dvAboutMinutes", { n: deliverySettings.estimatedMinutes })}
            </span>
            <span>·</span>
            <span className="text-amber-900">
              {live?.zoned ? t("dvFeeByAddress") : t("dvFeeIs", { amount: formatCurrency(deliverySettings.defaultFee, currency) })}
            </span>
            {deliverySettings.minOrderAmount > 0 && (
              <>
                <span>·</span>
                <span className="text-amber-900">
                  {t("dvMinOrder", { amount: formatCurrency(deliverySettings.minOrderAmount, currency) })}
                </span>
              </>
            )}
            {deliverySettings.freeDeliveryThreshold !== null && (
              <>
                <span>·</span>
                <span className="font-semibold text-emerald-700">
                  {t("dvFreeOver", { amount: formatCurrency(deliverySettings.freeDeliveryThreshold, currency) })}
                </span>
              </>
            )}
          </div>

          {/* Track Your Order Search Bar */}
          {live ? <FindOrder slug={restaurant.slug} language={language} /> : <form
            onSubmit={handleTrackLookup}
            className="mt-4 flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5 sm:flex-row sm:items-center"
          >
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold text-zinc-800">
                Already placed a delivery order? Track live status
              </p>
              {trackError && (
                <p className="mt-0.5 text-[11px] font-medium text-rose-600">
                  {trackError}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => {
                  setTrackCode(e.target.value);
                  if (trackError) setTrackError(null);
                }}
                placeholder="Enter DEL- or ORD- number"
                className="h-9 w-full sm:w-52 rounded-xl border border-zinc-200 bg-white px-3 font-mono text-xs outline-none focus:border-amber-500"
              />
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                isLoading={trackingLookup}
                leftIcon={<Truck className="h-3.5 w-3.5" />}
              >
                Track Order
              </Button>
            </div>
          </form>}
        </div>

        {invitation && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <p><b className="block text-sm">{t("rwInvitedTitle")}</b>{t("rwInvitedText", { p: rewards.data!.program.referral!.percent })}</p>
            <Button size="sm" onClick={() => setRewardsOpen(true)}>{t("rwJoin")}</Button>
          </div>
        )}
        <HappyHourNote data={rewards.data} words={words} channel="DELIVERY" />

        {/* Search & Categories */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={cn(
                "rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer",
                selectedCategory === "ALL"
                  ? "bg-zinc-900 text-white"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              )}
            >
              {t("all")} ({items.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer",
                  selectedCategory === cat.id
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("dvSearchDishes")}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-xs outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Featured Items */}
        {featuredItems.length > 0 && selectedCategory === "ALL" && !search && (
          <div className="space-y-3">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-900">
              <Sparkles className="h-4 w-4 text-amber-600" />
              {t("dvFeatured")}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {featuredItems.slice(0, 3).map((item) => (
                <div
                  key={`feat-${item.id}`}
                  className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex gap-3">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={sizedImage(item.imageUrl, 640)} loading="lazy" decoding="async"
                        alt={item.name}
                        className="h-16 w-16 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <Utensils className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-zinc-900">
                        {item.name}
                      </p>
                      <p className="line-clamp-2 text-[11px] text-zinc-500">
                        {item.description ?? item.categoryName}
                      </p>
                      <p className="mt-1 text-xs font-extrabold text-amber-700">
                        {formatCurrency(item.basePrice, currency)}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-3 w-full"
                    disabled={!deliverySettings.isEnabled}
                    onClick={() => quickAddItem(item)}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    {t("dvAddToCart")}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Menu Items Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center text-xs text-zinc-500">
              {t("dvNoDishes")}
            </div>
          ) : (
            filteredItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <div className="space-y-2.5">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={sizedImage(item.imageUrl, 640)} loading="lazy" decoding="async"
                      alt={item.name}
                      className="h-40 w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-32 w-full items-center justify-center rounded-xl bg-zinc-100 text-zinc-400">
                      <Utensils className="h-8 w-8" />
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-zinc-900">
                        {item.name}
                      </h3>
                      <p className="text-[11px] text-zinc-500">
                        {item.categoryName}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold text-zinc-900">
                      {formatCurrency(item.basePrice, currency)}
                    </span>
                  </div>
                  {item.description && (
                    <p className="line-clamp-2 text-xs text-zinc-600">
                      {item.description}
                    </p>
                  )}
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  className="mt-4 w-full"
                  disabled={!deliverySettings.isEnabled}
                  onClick={() => quickAddItem(item)}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  {item.variants.length > 0 || item.modifiers.length > 0
                    ? "Customize & Add"
                    : "Add to Cart"}
                </Button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Sticky Bottom Cart Bar */}
      {totalCount > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 mx-auto max-w-xl px-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-zinc-900 px-5 py-3.5 text-white shadow-xl hover:bg-zinc-800 cursor-pointer"
          >
            <span className="flex items-center gap-2 text-xs font-bold">
              <ShoppingBag className="h-4 w-4 text-amber-400" />
              {totalCount} {totalCount === 1 ? "item" : "items"} in cart
            </span>
            <span className="text-sm font-extrabold text-amber-400">
              Checkout · {formatCurrency(live ? subtotal : grandTotal, currency)}
            </span>
          </button>
        </div>
      )}

      {/* Customize Item Modal */}
      {customizingItem && (
        <div ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-900">
                {customizingItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {customizingItem.variants.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-bold text-zinc-700">{t("dvChooseSize")}</p>
                <div className="grid grid-cols-2 gap-2">
                  {customizingItem.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left font-semibold cursor-pointer",
                        selectedVariantId === v.id
                          ? "border-amber-600 bg-amber-50 text-amber-900"
                          : "border-zinc-200 bg-white text-zinc-700"
                      )}
                    >
                      {v.name}{" "}
                      {v.priceDelta !== 0 &&
                        `(+${formatCurrency(v.priceDelta, currency)})`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {customizingItem.modifiers.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-bold text-zinc-700">Add-ons</p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {customizingItem.modifiers.map((m) => {
                    const checked = selectedModifierIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex items-center justify-between rounded-xl border border-zinc-200 px-3 py-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedModifierIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== m.id)
                                  : [...prev, m.id]
                              )
                            }
                          />
                          {m.name}
                        </span>
                        <span className="font-bold text-zinc-700">
                          +{formatCurrency(m.priceDelta, currency)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <input
              type="text"
              value={itemNotes}
              onChange={(e) => setItemNotes(e.target.value)}
              placeholder={t("instructions")}
              className="h-9 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
            />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setItemQty((q) => Math.max(1, q - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center font-bold">{itemQty}</span>
                <button
                  type="button"
                  onClick={() => setItemQty((q) => q + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <Button
                variant="secondary"
                className="flex-1"
                onClick={confirmCustomItem}
              >
                {t("dvAddToCart")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div
          onClick={() => setCartOpen(false)}
          ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex justify-end bg-zinc-950/50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
                <ShoppingBag className="h-4 w-4 text-amber-600" />
                {t("dvCartTitle")}
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {cart.length === 0 ? (
                <p className="py-12 text-center text-zinc-500">
                  Your cart is empty. Add delicious dishes from the menu!
                </p>
              ) : (
                <>
                  {/* Cart Lines */}
                  <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 px-3">
                    {cart.map((line) => (
                      <div
                        key={line.key}
                        className="flex items-start justify-between gap-2 py-3"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-zinc-900">
                            {line.name}
                            {line.variantName ? ` (${line.variantName})` : ""}
                          </p>
                          {line.modifierNames.length > 0 && (
                            <p className="text-[11px] text-zinc-500">
                              + {line.modifierNames.join(", ")}
                            </p>
                          )}
                          {line.notes && (
                            <p className="text-[11px] italic text-amber-700">
                              Note: {line.notes}
                            </p>
                          )}
                          <p className="mt-0.5 font-semibold text-zinc-700">
                            {formatCurrency(
                              line.unitPrice * line.quantity,
                              currency
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev
                                  .map((c) =>
                                    c.key === line.key
                                      ? { ...c, quantity: c.quantity - 1 }
                                      : c
                                  )
                                  .filter((c) => c.quantity > 0)
                              )
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-bold">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((c) =>
                                  c.key === line.key
                                    ? { ...c, quantity: c.quantity + 1 }
                                    : c
                                )
                              )
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.filter((c) => c.key !== line.key)
                              )
                            }
                            className="ml-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {live ? (
                    <CheckoutForm
                      language={language} menu={liveData} live={live} rewards={rewards} offers={offers} verified={!!identity} knownName={identity?.name ?? ""} identity={identityPanel}
                      cart={cart.map(({ menuItemId, quantity, variantId, modifierIds, notes }) => ({ menuItemId, quantity, variantId, modifierIds, notes }))}
                      onEarlier={(ordered) => setCart(withoutOrdered(cart, ordered))}
                      onPlaced={({ trackingPath }) => { setCart([]); offers.clear(); setCartOpen(false); router.push(trackingPath); }}
                    />
                  ) : (<>
                  {rewards.data && <OfferPicker words={words} rewards={rewards.data} choice={offers.choice} onChange={offers.setChoice} state={offerQuote} />}

                  {/* Totals Summary */}
                  <div aria-busy={offerQuote.waiting} className={cn("rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-1.5 transition-opacity", offerQuote.waiting && "opacity-60")}>
                    <div className="flex justify-between text-zinc-600">
                      <span>Subtotal</span>
                      <span>{formatCurrency(bill.subtotal, currency)}</span>
                    </div>
                    <OfferRows words={words} state={offerQuote} />
                    {bill.taxAmount > 0 && (
                      <div className="flex justify-between text-zinc-600">
                        <span>Tax ({restaurant.taxRate}%)</span>
                        <span>{formatCurrency(bill.taxAmount, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-zinc-600">
                      <span>Delivery Fee</span>
                      <span>
                        {deliveryFee === 0
                          ? "FREE"
                          : formatCurrency(deliveryFee, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-extrabold text-zinc-900">
                      <span>Grand Total</span>
                      <span>{formatCurrency(grandTotal, currency)}</span>
                    </div>
                  </div>

                  {identityPanel}

                  {/* Checkout Form */}
                  <form
                    id="delivery-checkout-form"
                    onSubmit={handlePlaceOrder}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-zinc-900">
                        Delivery Address &amp; Contact
                      </p>
                    </div>

                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full Name"
                      className="h-10 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                    />

                    <div className="space-y-1">
                      <InternationalPhoneInput
                        value={customerPhone}
                        onChange={(val) => {
                          setCustomerPhone(val);
                          if (phoneError) setPhoneError(null);
                        }}
                        country={phoneCountry}
                        onCountryChange={setPhoneCountry}
                        defaultCountry="PK"
                        placeholder="0340 1234567"
                        required
                        hasError={Boolean(phoneError)}
                      />
                      {phoneError && (
                        <p className="text-[11px] text-rose-600">
                          {phoneError}
                        </p>
                      )}
                    </div>

                    <SmartEmailInput
                      value={customerEmail}
                      onChange={setCustomerEmail}
                      placeholder="Email (optional)"
                      className="h-10"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={houseNumber}
                        onChange={(e) => setHouseNumber(e.target.value)}
                        placeholder="House Number"
                        className="h-10 rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        required
                        value={street}
                        onChange={(e) => setStreet(e.target.value)}
                        placeholder="Street"
                        className="h-10 rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {deliverySettings.areaFees.length > 0 ? (
                        <select
                          required
                          value={area}
                          onChange={(e) => setArea(e.target.value)}
                          className="h-10 rounded-xl border border-zinc-200 bg-white px-3 outline-none focus:border-amber-500"
                        >
                          <option value="">Select Area...</option>
                          {deliverySettings.areaFees.map((af) => (
                            <option key={af.area} value={af.area}>
                              {af.area} ({formatCurrency(af.fee, currency)})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          required
                          value={area}
                          onChange={(e) => setArea(e.target.value)}
                          placeholder="Area"
                          className="h-10 rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                        />
                      )}
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="City"
                        className="h-10 rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                      />
                    </div>

                    <input
                      type="text"
                      value={deliveryInstructions}
                      onChange={(e) => setDeliveryInstructions(e.target.value)}
                      placeholder="Delivery instructions (optional)"
                      className="h-10 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                    />

                    {/* Payment Method */}
                    <div className="space-y-1.5">
                      <p className="font-bold text-zinc-900">Payment Method</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("CASH")}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border px-3 py-2.5 font-semibold cursor-pointer",
                            paymentMethod === "CASH"
                              ? "border-amber-600 bg-amber-50 text-amber-950"
                              : "border-zinc-200 bg-white text-zinc-700"
                          )}
                        >
                          <Truck className="h-4 w-4" />
                          Cash on Delivery
                        </button>
                        {deliverySettings.onlinePaymentConfigured ? (
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("CARD")}
                            className={cn(
                              "flex items-center gap-2 rounded-xl border px-3 py-2.5 font-semibold cursor-pointer",
                              paymentMethod === "CARD"
                                ? "border-amber-600 bg-amber-50 text-amber-950"
                                : "border-zinc-200 bg-white text-zinc-700"
                            )}
                          >
                            <CreditCard className="h-4 w-4" />
                            Online Payment
                          </button>
                        ) : (
                          <div className="flex items-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-3 py-2 text-[10px] text-zinc-500">
                            Online gateway not configured
                          </div>
                        )}
                      </div>
                    </div>

                    <Button
                      type="submit"
                      size="lg"
                      variant="secondary"
                      className="w-full"
                      isLoading={submitting}
                      disabled={!deliverySettings.isEnabled || offerQuote.waiting || !!quote?.problems.length}
                    >
                      Place Delivery Order · {formatCurrency(grandTotal, currency)}
                    </Button>
                  </form>
                  </>)}
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {rewardsOpen && (
        <BottomSheet title="Rewards" eyebrow={restaurant.name} onClose={() => setRewardsOpen(false)}>
          <RewardsView
            rewards={rewards} words={words} slug={restaurant.slug} invite={invite} chosen={offers.choice} identity={identityPanel}
            onUse={(use) => { offers.use(use); setRewardsOpen(false); if (cart.length) setCartOpen(true); else toast({ variant: "success", title: "Added to your next order", description: "Pick your dishes and check out." }); }}
          />
        </BottomSheet>
      )}
      <BilingualGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guide={PUBLIC_DELIVERY_GUIDE}
      />
    </div>
  );
}
