"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import { flyToCart } from "@/components/motion/flyToCart";
import { exitMotion } from "@/components/motion/exitMotion";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { SlidingTabs } from "@/components/motion/SlidingTabs";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  CreditCard,
  Flame,
  Gift,
  GlassWater,
  HelpCircle,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Utensils,
  Wifi,
  X,
} from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { Button } from "@/components/ui/Button";
import { GUEST_TABLE_APP_GUIDE } from "@/config/system-guides";
import { useToast } from "@/components/ui/ToastProvider";
import { playNotificationChime } from "@/lib/sound";
import {
  GuestCheckoutModal,
} from "@/features/guest/GuestCheckoutModal";
import { VisitGate } from "@/features/guest/VisitGate";
import type { GuestAccessState } from "@/lib/guest-access";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { resolveEmail } from "@/lib/email-address";
import { GuestAiMenuChat } from "@/features/guest/GuestAiMenuChat";
import {
  GuestGamesPanel,
  type GuestGameSessionItem,
} from "@/features/guest/GuestGamesPanel";
import {
  GuestFeedbackPanel,
  type GuestReviewItem,
} from "@/features/guest/GuestFeedbackPanel";
import {
  GuestRewardsPanel,
  type GuestLoyaltyStatus,
} from "@/features/guest/GuestRewardsPanel";
import { cn, formatCurrency } from "@/lib/utils";
import {
  formatRestaurantTimings,
  isRestaurantOpenNow,
} from "@/lib/restaurant-hours";

export interface GuestExperienceData {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    phone: string | null;
    address: string | null;
    currency: string;
    openingTime?: string | null;
    closingTime?: string | null;
    openingDays?: string | null;
    wifiSsid: string | null;
    wifiPassword: string | null;
    taxRate: number;
    serviceChargeRate: number;
    aiMenuEnabled?: boolean;
    publicReviewsEnabled?: boolean;
    acceptedPaymentMethods?: string[];
    bankAccountTitle?: string | null;
    bankIban?: string | null;
    easypaisaNumber?: string | null;
    jazzcashNumber?: string | null;
    guestGuideImages?: Array<{ url: string; caption?: string }>;
  };
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
    capacity: number;
    status: string;
  };
  categories: Array<{
    id: string;
    name: string;
    description: string | null;
  }>;
  items: Array<{
    id: string;
    categoryId: string;
    categoryName: string;
    name: string;
    description: string | null;
    basePrice: number;
    imageUrl: string | null;
    allergens: string[];
    spiceLevel: string;
    prepTimeMinutes: number;
    isVegetarian: boolean;
    isVegan: boolean;
    isGlutenFree: boolean;
    isFeatured: boolean;
    todayOrdersCount?: number;
    variants: Array<{
      id: string;
      name: string;
      priceDelta: number;
      isDefault: boolean;
    }>;
    modifiers: Array<{
      id: string;
      groupName: string;
      name: string;
      priceDelta: number;
      isRequired: boolean;
      maxSelect: number;
    }>;
  }>;
  combos: Array<{
    id: string;
    name: string;
    description: string | null;
    comboPrice: number;
    originalPrice: number;
    badgeText: string | null;
    items: Array<{
      menuItemId: string;
      name: string;
      quantity: number;
    }>;
  }>;
  access: GuestAccessState;
  tableTotal: number;
  activeOrders: Array<{
    mine: boolean;
    pendingAmount: number;
    id: string;
    orderNumber: string;
    status: string;
    priority: string;
    guestName: string | null;
    guestEmail: string | null;
    subtotal: number;
    taxAmount: number;
    serviceCharge: number;
    discountAmount: number;
    tipAmount: number;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    estimatedPrepMinutes: number;
    estimatedReadyAt: string;
    approvedAt: string | null;
    readyAt: string | null;
    servedAt: string | null;
    payments?: Array<{
      id: string;
      amount: number;
      tipAmount: number;
      totalPaid: number;
      method: string;
      splitLabel: string | null;
      createdAt: string;
    }>;
    notes: string | null;
    createdAt: string;
    items: Array<{
      id: string;
      nameSnapshot: string;
      unitPrice: number;
      quantity: number;
      notes: string | null;
      status: string;
    }>;
  }>;
  serviceRequests: Array<{
    id: string;
    type: string;
    message: string | null;
    status: string;
    createdAt: string;
  }>;
  reviewStats: {
    average: number;
    count: number;
  };
  recentReviews: GuestReviewItem[];
  gameSessions: GuestGameSessionItem[];
}

interface CartEntry {
  key: string;
  menuItemId?: string;
  comboDealId?: string;
  name: string;
  unitPrice: number;
  quantity: number;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  modifierNames: string[];
  notes: string;
}

const SPICE_LABELS: Record<string, string> = {
  NONE: "",
  MILD: "Mild",
  MEDIUM: "Medium",
  HOT: "Hot",
  EXTRA_HOT: "Extra Hot",
};

const ORDER_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  PENDING_APPROVAL: {
    label: "Waiting for Staff Approval",
    color: "bg-amber-100 text-amber-800 border-amber-200",
  },
  APPROVED: {
    label: "Approved · Sent to Kitchen",
    color: "bg-blue-100 text-blue-800 border-blue-200",
  },
  PREPARING: {
    label: "Preparing in Kitchen",
    color: "bg-orange-100 text-orange-800 border-orange-200",
  },
  READY: {
    label: "Ready to Serve",
    color: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  SERVED: {
    label: "Served at Table",
    color: "bg-zinc-100 text-zinc-800 border-zinc-200",
  },
};

export function GuestTableApp({
  initialData,
  slug,
  token,
}: {
  initialData: GuestExperienceData;
  slug: string;
  token: string;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<GuestExperienceData>(initialData);
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "menu" | "orders" | "rewards" | "games" | "feedback" | "assist"
  >("menu");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [dietFilter, setDietFilter] = useState<"ALL" | "VEG" | "VEGAN" | "GF">(
    "ALL"
  );

  // Customization modal state
  const [selectedItem, setSelectedItem] = useState<
    GuestExperienceData["items"][number] | null
  >(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [selectedModifierIds, setSelectedModifierIds] = useState<string[]>([]);
  const [itemQuantity, setItemQuantity] = useState(1);
  const [itemNotes, setItemNotes] = useState("");

  // Cart & checkout state
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [loyaltyStatus, setLoyaltyStatus] = useState<GuestLoyaltyStatus | null>(
    null
  );
  const [redeemReward, setRedeemReward] = useState(false);
  const [checkoutOrder, setCheckoutOrder] = useState<
    GuestExperienceData["activeOrders"][number] | null
  >(null);

  // Wi-Fi & assistance state
  const [wifiOpen, setWifiOpen] = useState(false);
  const [sendingRequest, setSendingRequest] = useState<string | null>(null);
  const [customAssistMsg, setCustomAssistMsg] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [mealFinderOpen, setMealFinderOpen] = useState(false);
  const [selectedMood, setSelectedMood] = useState<
    "CHEF" | "QUICK" | "SPICY" | "HEALTHY" | "BUDGET"
  >("CHEF");
  const [maxBudget, setMaxBudget] = useState("");
  const [lastOrderCart, setLastOrderCart] = useState<CartEntry[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(`tableos_last_order_${slug}`);
      const parsed = raw ? (JSON.parse(raw) as CartEntry[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevOrderStatusRef = useRef<Map<string, string>>(
    new Map(data.activeOrders.map((o) => [o.id, o.status]))
  );

  const currency = data.restaurant.currency;

  useEffect(() => {
    if (data.activeOrders.length === 0) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, [data.activeOrders.length]);

  const loadLiveStatus = async () => {
    try {
      const res = await fetch(`/api/public/r/${slug}/t/${token}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const fresh = (await res.json()) as GuestExperienceData;
        for (const order of fresh.activeOrders) {
          const prev = prevOrderStatusRef.current.get(order.id);
          if (prev && prev !== order.status) {
            if (order.status === "READY") {
              playNotificationChime("ready");
              toast({
                variant: "success",
                title: `Order ${order.orderNumber} is Ready!`,
                description: "Your order is on its way to your table.",
              });
            } else if (
              order.status === "APPROVED" ||
              order.status === "PREPARING"
            ) {
              playNotificationChime("alert");
              toast({
                variant: "info",
                title: `Order ${order.orderNumber} Update`,
                description:
                  order.status === "APPROVED"
                    ? "Your order has been approved by staff."
                    : "The kitchen is now preparing your order.",
              });
            }
          }
        }
        prevOrderStatusRef.current = new Map(
          fresh.activeOrders.map((o) => [o.id, o.status])
        );
        setData(fresh);
      }
    } catch {
      // Ignore silent background sync errors
    }
  };

  const syncLiveStatus = useLiveData(TOPICS.guestTable, loadLiveStatus);

  const refreshLiveStatus = async () => {
    setRefreshing(true);
    try {
      await syncLiveStatus();
    } finally {
      setRefreshing(false);
    }
  };

  const isReserved = data.access === "OPEN" && data.table.status === "RESERVED";
  const isTableUnavailable = isReserved || !["MEMBER", "OPEN"].includes(data.access);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (selectedCategory !== "ALL" && item.categoryId !== selectedCategory) {
        return false;
      }
      if (dietFilter === "VEG" && !item.isVegetarian) return false;
      if (dietFilter === "VEGAN" && !item.isVegan) return false;
      if (dietFilter === "GF" && !item.isGlutenFree) return false;
      if (q) {
        const hay = `${item.name} ${item.description ?? ""} ${item.categoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.items, selectedCategory, dietFilter, search]);

  const mealFinderPicks = useMemo(() => {
    const budgetCap = Number(maxBudget);
    const hasBudget = maxBudget.trim() !== "" && Number.isFinite(budgetCap) && budgetCap > 0;
    let pool = data.items.filter((item) =>
      hasBudget ? item.basePrice <= budgetCap : true
    );

    if (selectedMood === "QUICK") {
      const fast = pool.filter((i) => i.prepTimeMinutes <= 15);
      pool = (fast.length > 0 ? fast : pool)
        .slice()
        .sort((a, b) => a.prepTimeMinutes - b.prepTimeMinutes);
    } else if (selectedMood === "SPICY") {
      const spicy = pool.filter((i) => i.spiceLevel !== "NONE");
      pool = (spicy.length > 0 ? spicy : pool).slice();
    } else if (selectedMood === "HEALTHY") {
      const healthy = pool.filter(
        (i) => i.isVegetarian || i.isVegan || i.isGlutenFree
      );
      pool = (healthy.length > 0 ? healthy : pool).slice();
    } else if (selectedMood === "BUDGET") {
      pool = pool.slice().sort((a, b) => a.basePrice - b.basePrice);
    } else {
      pool = pool
        .slice()
        .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    }

    return pool.slice(0, 4);
  }, [data.items, maxBudget, selectedMood]);

  const trendingItems = useMemo(() => {
    return data.items
      .filter((item) => (item.todayOrdersCount ?? 0) > 0)
      .slice()
      .sort((a, b) => (b.todayOrdersCount ?? 0) - (a.todayOrdersCount ?? 0))
      .slice(0, 3);
  }, [data.items]);

  const quickAddSingleItem = (item: GuestExperienceData["items"][number]) => {
    const key = `item::${item.id}::base::`;
    setCart((prev) => {
      const existing = prev.find((e) => e.key === key);
      if (existing) {
        return prev.map((e) =>
          e.key === key ? { ...e, quantity: e.quantity + 1 } : e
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
          modifierIds: [],
          modifierNames: [],
          notes: "",
        },
      ];
    });
    toast({
      variant: "success",
      title: `Added ${item.name}`,
      description: "Added to your order cart.",
    });
  };

  const handleReorderLastMeal = () => {
    if (lastOrderCart.length === 0) return;
    setCart((prev) => {
      const merged = [...prev];
      for (const entry of lastOrderCart) {
        const idx = merged.findIndex((e) => e.key === entry.key);
        if (idx >= 0) {
          merged[idx] = {
            ...merged[idx],
            quantity: merged[idx].quantity + entry.quantity,
          };
        } else {
          merged.push(entry);
        }
      }
      return merged;
    });
    setCartOpen(true);
    toast({
      variant: "success",
      title: "Previous order added!",
      description: `${lastOrderCart.length} item(s) loaded into your cart.`,
    });
  };

  const openItemModal = (item: GuestExperienceData["items"][number]) => {
    setSelectedItem(item);
    const defaultVar =
      item.variants.find((v) => v.isDefault) ?? item.variants[0];
    setSelectedVariantId(defaultVar ? defaultVar.id : "");
    setSelectedModifierIds([]);
    setItemQuantity(1);
    setItemNotes("");
  };

  const toggleModifier = (modId: string) => {
    setSelectedModifierIds((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const addSelectedItemToCart = () => {
    if (!selectedItem) return;
    const variant = selectedItem.variants.find(
      (v) => v.id === selectedVariantId
    );
    const mods = selectedItem.modifiers.filter((m) =>
      selectedModifierIds.includes(m.id)
    );
    const unitPrice =
      selectedItem.basePrice +
      (variant?.priceDelta ?? 0) +
      mods.reduce((sum, m) => sum + m.priceDelta, 0);

    const key = [
      selectedItem.id,
      variant?.id ?? "base",
      mods
        .map((m) => m.id)
        .sort()
        .join(","),
      itemNotes.trim(),
    ].join("::");

    setCart((prev) => {
      const existing = prev.find((e) => e.key === key);
      if (existing) {
        return prev.map((e) =>
          e.key === key ? { ...e, quantity: e.quantity + itemQuantity } : e
        );
      }
      return [
        ...prev,
        {
          key,
          menuItemId: selectedItem.id,
          name: selectedItem.name,
          unitPrice,
          quantity: itemQuantity,
          variantId: variant?.id,
          variantName: variant?.name,
          modifierIds: mods.map((m) => m.id),
          modifierNames: mods.map((m) => m.name),
          notes: itemNotes.trim(),
        },
      ];
    });

    toast({
      variant: "success",
      title: "Added to order",
      description: `${itemQuantity} × ${selectedItem.name}`,
    });
    setSelectedItem(null);
  };

  const addComboToCart = (combo: GuestExperienceData["combos"][number]) => {
    const key = `combo::${combo.id}`;
    setCart((prev) => {
      const existing = prev.find((e) => e.key === key);
      if (existing) {
        return prev.map((e) =>
          e.key === key ? { ...e, quantity: e.quantity + 1 } : e
        );
      }
      return [
        ...prev,
        {
          key,
          comboDealId: combo.id,
          name: combo.name,
          unitPrice: combo.comboPrice,
          quantity: 1,
          modifierIds: [],
          modifierNames: [],
          notes: "",
        },
      ];
    });
    toast({
      variant: "success",
      title: "Combo added",
      description: combo.name,
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.key === key
            ? { ...entry, quantity: entry.quantity + delta }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const refreshLoyalty = useCallback(
    async (email: string) => {
      const cleaned = email.trim().toLowerCase();
      if (!cleaned || !cleaned.includes("@")) return;
      try {
        const res = await fetch(
          `/api/public/r/${slug}/t/${token}/loyalty?email=${encodeURIComponent(
            cleaned
          )}`
        );
        if (res.ok) {
          const status = (await res.json()) as GuestLoyaltyStatus;
          setLoyaltyStatus(status);
        }
      } catch {
        // Ignore silent loyalty fetch errors
      }
    },
    [slug, token]
  );

  useLiveData(TOPICS.loyalty, () => refreshLoyalty(resolveEmail(guestEmail)));

  useEffect(() => {
    let active = true;
    const loadSavedGuest = async () => {
      try {
        const savedEmail = window.localStorage.getItem("tableos_guest_email");
        if (!savedEmail || !active) return;
        const res = await fetch(
          `/api/public/r/${slug}/t/${token}/loyalty?email=${encodeURIComponent(
            savedEmail.trim().toLowerCase()
          )}`
        );
        if (!active) return;
        setGuestEmail(savedEmail);
        if (res.ok) {
          const status = (await res.json()) as GuestLoyaltyStatus;
          if (active) setLoyaltyStatus(status);
        }
      } catch {
        // Ignore storage or fetch errors
      }
    };
    void loadSavedGuest();
    return () => {
      active = false;
    };
  }, [slug, token]);

  const handleGuestEmailChange = useCallback(
    (email: string) => {
      setGuestEmail(email);
      try {
        if (email.trim()) {
          window.localStorage.setItem("tableos_guest_email", email.trim());
        }
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const cartSubtotal = cart.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const canApplyReward = Boolean(redeemReward && loyaltyStatus?.canRedeem);
  const cartDiscount = canApplyReward
    ? Number(((cartSubtotal * 15) / 100).toFixed(2))
    : 0;
  const discountedSubtotal = Math.max(0, cartSubtotal - cartDiscount);
  const cartTax = (discountedSubtotal * data.restaurant.taxRate) / 100;
  const cartService =
    (discountedSubtotal * data.restaurant.serviceChargeRate) / 100;
  const cartTotal = discountedSubtotal + cartTax + cartService;
  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartEstimatedMinutes = useMemo(() => {
    if (cart.length === 0) return 0;
    const maxItemPrep = Math.max(
      10,
      ...cart.map((entry) => {
        if (!entry.menuItemId) return 15;
        return (
          data.items.find((i) => i.id === entry.menuItemId)?.prepTimeMinutes ??
          15
        );
      })
    );
    const qtyBuffer = Math.min(10, Math.max(0, totalCartItems - 2) * 2);
    return maxItemPrep + qtyBuffer + 3;
  }, [cart, data.items, totalCartItems]);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (isTableUnavailable) {
      toast({
        variant: "error",
        title: "Ordering unavailable",
        description: isReserved
          ? "This table is reserved. Please ask our staff to seat you."
          : "Join the table first, using the box above the menu.",
      });
      return;
    }

    setSubmittingOrder(true);
    try {
      const res = await fetch(`/api/public/r/${slug}/t/${token}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((entry) => ({
            menuItemId: entry.menuItemId,
            comboDealId: entry.comboDealId,
            quantity: entry.quantity,
            variantId: entry.variantId,
            modifierIds: entry.modifierIds,
            notes: entry.notes,
          })),
          guestName: guestName.trim(),
          guestEmail: resolveEmail(guestEmail),
          notes: orderNotes.trim(),
          redeemReward: canApplyReward,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Order could not be placed",
          description:
            payload?.error?.message ?? "Please check your order and try again.",
        });
        return;
      }

      if (guestEmail.trim()) {
        handleGuestEmailChange(resolveEmail(guestEmail));
        void refreshLoyalty(resolveEmail(guestEmail));
      }
      try {
        window.localStorage.setItem(
          `tableos_last_order_${slug}`,
          JSON.stringify(cart)
        );
        setLastOrderCart(cart);
      } catch {
        // Ignore storage quota errors
      }
      setCart([]);
      setOrderNotes("");
      setRedeemReward(false);
      setCartOpen(false);
      setActiveTab("orders");
      await refreshLiveStatus();

      toast({
        variant: "success",
        title: `Order ${payload.order.orderNumber} placed!`,
        description: payload.loyaltyPoints
          ? `Sent for staff approval. You now have ${payload.loyaltyPoints} loyalty points!`
          : "Sent to staff for 1-tap approval.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to send your order right now.",
      });
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleServiceRequest = async (
    type: "WAITER_CALL" | "WATER" | "BILL" | "CUTLERY" | "OTHER",
    message?: string
  ) => {
    setSendingRequest(type);
    try {
      const res = await fetch(
        `/api/public/r/${slug}/t/${token}/service-requests`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type,
            message: message?.trim() ?? "",
          }),
        }
      );
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Request failed",
          description: payload?.error?.message ?? "Please try again.",
        });
        return;
      }
      setCustomAssistMsg("");
      await refreshLiveStatus();
      toast({
        variant: "success",
        title: "Staff notified!",
        description: "A team member will be at your table shortly.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Could not send request right now.",
      });
    } finally {
      setSendingRequest(null);
    }
  };

  return (
    <div onClickCapture={flyToCart} className="min-h-screen bg-[#f8f7f4] pb-28 text-zinc-900">
      {/* Sticky Top Restaurant & Table Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
                <Utensils className="h-4 w-4" />
              </div>
              <h1 className="truncate text-base font-bold text-zinc-900">
                {data.restaurant.name}
              </h1>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
              <span>
                Table{" "}
                <span className="font-semibold text-zinc-800">
                  {data.table.tableNumber}
                </span>
                {data.table.label ? ` · ${data.table.label}` : ""}
              </span>
              {(() => {
                const timings = formatRestaurantTimings(data.restaurant);
                const openNow = isRestaurantOpenNow(
                  data.restaurant.openingTime,
                  data.restaurant.closingTime
                );
                if (!timings) return null;
                return (
                  <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-zinc-500">
                    <span>·</span>
                    <Clock className="h-3 w-3 text-amber-600" />
                    <span>{timings}</span>
                    {openNow !== null && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[9px] font-bold",
                          openNow
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        )}
                      >
                        {openNow ? "Open" : "Closed"}
                      </span>
                    )}
                  </span>
                );
              })()}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="How it works"
              title="Page Guide (English / Roman Urdu)"
              className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 shrink-0 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span className="hidden sm:inline">Guide</span>
            </button>
            {data.restaurant.wifiSsid && (
              <button
                type="button"
                onClick={() => setWifiOpen(true)}
                aria-label="Guest Wi-Fi"
                title="Guest Wi-Fi"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 sm:px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100 shrink-0 cursor-pointer"
              >
                <Wifi className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span className="hidden sm:inline">Wi-Fi</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleServiceRequest("WAITER_CALL")}
              disabled={sendingRequest !== null}
              className="inline-flex h-8 items-center justify-center gap-1 sm:gap-1.5 rounded-xl bg-amber-600 px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5 shrink-0" />
              {sendingRequest === "WAITER_CALL" ? (
                "Calling..."
              ) : (
                <>
                  <span className="sm:hidden">Waiter</span>
                  <span className="hidden sm:inline">Call Waiter</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto grid max-w-3xl grid-cols-6 border-t border-zinc-100 px-1">
          <button
            type="button"
            onClick={() => setActiveTab("menu")}
            className={cn(
              "py-2.5 text-[11px] sm:text-xs font-semibold transition-colors border-b-2",
              activeTab === "menu"
                ? "border-amber-600 text-amber-700"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            Menu ({data.items.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={cn(
              "py-2.5 text-[11px] sm:text-xs font-semibold transition-colors border-b-2",
              activeTab === "orders"
                ? "border-amber-600 text-amber-700"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            Orders ({data.activeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rewards")}
            className={cn(
              "py-2.5 text-[11px] sm:text-xs font-semibold transition-colors border-b-2",
              activeTab === "rewards"
                ? "border-amber-600 text-amber-700"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            Rewards
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("games")}
            className={cn(
              "py-2.5 text-[11px] sm:text-xs font-semibold transition-colors border-b-2",
              activeTab === "games"
                ? "border-amber-600 text-amber-700"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            Games
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("feedback")}
            className={cn(
              "py-2.5 text-[11px] sm:text-xs font-semibold transition-colors border-b-2",
              activeTab === "feedback"
                ? "border-amber-600 text-amber-700"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            Feedback
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("assist")}
            className={cn(
              "py-2.5 text-[11px] sm:text-xs font-semibold transition-colors border-b-2",
              activeTab === "assist"
                ? "border-amber-600 text-amber-700"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            )}
          >
            Service
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4">
        {activeTab === "menu" && (
          <div className="space-y-4">
            <VisitGate
              access={data.access}
              joinUrl={`/api/public/r/${slug}/t/${token}/session`}
              tableNumber={data.table.tableNumber}
              onJoined={refreshLiveStatus}
            />
            {isReserved && (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950 shadow-xs">
                <p className="text-sm font-bold text-rose-800">
                  Table {data.table.tableNumber} is reserved
                </p>
                <p className="mt-1 leading-relaxed text-rose-800">
                  Please ask our staff to seat you before ordering.
                </p>
              </div>
            )}
            {/* Search & Dietary Filters */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search dishes, ingredients, categories..."
                  className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "ALL", label: "All Dishes" },
                    { key: "VEG", label: "Vegetarian" },
                    { key: "VEGAN", label: "Vegan" },
                    { key: "GF", label: "Gluten-Free" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setDietFilter(chip.key)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium border transition-colors",
                      dietFilter === chip.key
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {/* Smart Meal Finder & 1-Click Reorder Bar */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setMealFinderOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    mealFinderOpen
                      ? "border-amber-600 bg-amber-50 text-amber-900"
                      : "border-amber-200 bg-amber-50/60 text-amber-800 hover:bg-amber-100/70"
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  Smart Meal Finder
                </button>
                {lastOrderCart.length > 0 && (
                  <button
                    type="button"
                    onClick={handleReorderLastMeal}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Order Again ({lastOrderCart.reduce((s, i) => s + i.quantity, 0)})
                  </button>
                )}
              </div>

              {mealFinderOpen && (
                <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-white p-4 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-zinc-900">
                        What are you in the mood for?
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Pick a vibe &amp; optional budget for instant dish picks
                      </p>
                    </div>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={maxBudget}
                      onChange={(e) => setMaxBudget(e.target.value)}
                      placeholder={`Max budget (${currency})`}
                      className="h-8 w-36 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: "CHEF", label: "Chef's Picks" },
                        { key: "QUICK", label: "Quick Bite" },
                        { key: "SPICY", label: "Spicy Craving" },
                        { key: "HEALTHY", label: "Light & Veg" },
                        { key: "BUDGET", label: "Best Value" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setSelectedMood(m.key)}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                          selectedMood === m.key
                            ? "bg-amber-600 text-white"
                            : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {mealFinderPicks.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No dishes match that budget — try increasing your max budget.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {mealFinderPicks.map((pick) => (
                        <div
                          key={pick.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-zinc-900">
                              {pick.name}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {formatCurrency(pick.basePrice, currency)} ·{" "}
                              {pick.prepTimeMinutes} min
                            </p>
                          </div>
                          <button
                            type="button"
                            data-add-to-cart
                            onClick={() => quickAddSingleItem(pick)}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 text-[11px] font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            Add
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Trending Today Social Proof */}
            {trendingItems.length > 0 && (
              <div className="rounded-2xl border border-rose-200/70 bg-gradient-to-r from-rose-50/80 via-amber-50/50 to-white p-3.5 shadow-xs">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-700">
                  <Flame className="h-3.5 w-3.5 text-rose-600" />
                  Trending Today
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {trendingItems.map((tItem) => (
                    <div
                      key={tItem.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-zinc-900">
                          {tItem.name}
                        </p>
                        <p className="text-[11px] font-medium text-rose-600">
                          Ordered {tItem.todayOrdersCount}x today
                        </p>
                      </div>
                      <button
                        type="button"
                        data-add-to-cart
                        onClick={() => quickAddSingleItem(tItem)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2 text-[11px] font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Category Pills */}
            {data.categories.length > 0 && (
              <SlidingTabs className="flex gap-2 overflow-x-auto pb-1" indicatorClassName="rounded-xl bg-amber-600">
                <button
                  type="button"
                  aria-pressed={selectedCategory === "ALL"}
                  onClick={() => setSelectedCategory("ALL")}
                  className={cn(
                    "relative shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition-colors",
                    selectedCategory === "ALL"
                      ? "border-amber-600 bg-amber-600 text-white group-data-[sliding]/tabs:bg-transparent"
                      : "border-zinc-200 bg-white text-zinc-700"
                  )}
                >
                  All Categories
                </button>
                {data.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={selectedCategory === cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={cn(
                      "relative shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition-colors",
                      selectedCategory === cat.id
                        ? "border-amber-600 bg-amber-600 text-white group-data-[sliding]/tabs:bg-transparent"
                        : "border-zinc-200 bg-white text-zinc-700"
                    )}
                  >
                    {cat.name}
                  </button>
                ))}
              </SlidingTabs>
            )}

            {/* Combo Deals */}
            {data.combos.length > 0 && selectedCategory === "ALL" && !search && (
              <section className="space-y-2">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-900">
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  Combo Deals
                </h2>
                <div className="motion-stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {data.combos.map((combo) => (
                    <div
                      key={combo.id}
                      className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          {combo.badgeText && (
                            <span className="mb-1 inline-block rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              {combo.badgeText}
                            </span>
                          )}
                          <h3 className="text-sm font-bold text-zinc-900">
                            {combo.name}
                          </h3>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-amber-700">
                            {formatCurrency(combo.comboPrice, currency)}
                          </p>
                          {combo.originalPrice > combo.comboPrice && (
                            <p className="text-[11px] text-zinc-400 line-through">
                              {formatCurrency(combo.originalPrice, currency)}
                            </p>
                          )}
                        </div>
                      </div>
                      {combo.description && (
                        <p className="mt-1 text-xs text-zinc-600">
                          {combo.description}
                        </p>
                      )}
                      <p className="mt-2 text-[11px] text-zinc-600">
                        Includes:{" "}
                        {combo.items
                          .map((ci) => `${ci.quantity}× ${ci.name}`)
                          .join(", ")}
                      </p>
                      <Button
                        size="sm"
                        className="mt-3 w-full"
                        data-add-to-cart
                        onClick={() => addComboToCart(combo)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Combo
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Menu Items List */}
            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
                <p className="text-sm font-semibold text-zinc-800">
                  No dishes available yet
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {data.items.length === 0
                    ? "The restaurant has not added active menu items yet."
                    : "Try clearing your search or dietary filters."}
                </p>
              </div>
            ) : (
              <div className="motion-stagger grid grid-cols-1 gap-3">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => openItemModal(item)}
                    className="cursor-pointer rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs transition-all hover:border-amber-300"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-bold text-zinc-900">
                            {item.name}
                          </h3>
                          {item.isFeatured && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Popular
                            </span>
                          )}
                          {item.isVegetarian && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              Veg
                            </span>
                          )}
                          {item.isVegan && (
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                              Vegan
                            </span>
                          )}
                          {item.isGlutenFree && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                              GF
                            </span>
                          )}
                        </div>
                        {item.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-zinc-600">
                            {item.description}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {item.prepTimeMinutes} min
                          </span>
                          {(item.todayOrdersCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                              <Flame className="h-3 w-3 text-rose-600" />
                              {item.todayOrdersCount}x today
                            </span>
                          )}
                          {item.spiceLevel !== "NONE" && (
                            <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
                              <Flame className="h-3 w-3" />
                              {SPICE_LABELS[item.spiceLevel] ?? item.spiceLevel}
                            </span>
                          )}
                          {item.allergens.length > 0 && (
                            <span className="text-amber-700">
                              Allergens: {item.allergens.join(", ")}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        <span className="text-sm font-bold text-zinc-900">
                          {formatCurrency(item.basePrice, currency)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white">
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "orders" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-900">
                Table {data.table.tableNumber} Live Orders
              </h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void refreshLiveStatus()}
                isLoading={refreshing}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Button>
            </div>

            {data.tableTotal > 0 && (
              <p className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-xs font-semibold text-zinc-800">
                Whole table so far: {formatCurrency(data.tableTotal, currency)}
              </p>
            )}

            {data.activeOrders.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
                <p className="text-sm font-semibold text-zinc-800">
                  No active orders yet
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Browse the menu and add dishes to place your first order.
                </p>
                <Button
                  size="sm"
                  className="mt-4"
                  onClick={() => setActiveTab("menu")}
                >
                  Browse Menu
                </Button>
              </div>
            ) : (
              data.activeOrders.map((order) => {
                const statusInfo = ORDER_STATUS_LABELS[order.status] ?? {
                  label: order.status,
                  color: "bg-zinc-100 text-zinc-800 border-zinc-200",
                };
                return (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-zinc-900">
                          {order.orderNumber}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          <TimeAgo date={order.createdAt} /> ·{" "}
                          {order.mine ? "Your order" : order.guestName || "Table order"}
                        </p>
                      </div>
                      <span key={order.status}
                        className={cn(
                          "motion-pop rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                          statusInfo.color
                        )}
                      >
                        {statusInfo.label}
                      </span>
                    </div>

                    {/* Live Order ETA & Stage Tracker */}
                    {(() => {
                      const stages = [
                        { key: "PENDING_APPROVAL", label: "Placed" },
                        { key: "APPROVED", label: "Approved" },
                        { key: "PREPARING", label: "Cooking" },
                        { key: "READY", label: "Ready" },
                      ];
                      const activeIdx =
                        order.status === "SERVED"
                          ? 4
                          : Math.max(
                              0,
                              stages.findIndex((s) => s.key === order.status)
                            );
                      const targetMs = order.estimatedReadyAt
                        ? new Date(order.estimatedReadyAt).getTime()
                        : new Date(order.createdAt).getTime() + 18 * 60_000;
                      const minsLeft = Math.ceil((targetMs - nowMs) / 60_000);
                      const targetClock = new Date(targetMs).toLocaleTimeString(
                        [],
                        { hour: "numeric", minute: "2-digit" }
                      );

                      return (
                        <div className="mt-3 rounded-xl border border-zinc-100 bg-zinc-50/80 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            {order.status === "SERVED" ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                                <CheckCircle2 className="motion-pop h-3.5 w-3.5" />
                                Served · Enjoy your meal!
                              </span>
                            ) : order.status === "READY" ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                                <CheckCircle2 className="motion-pop h-3.5 w-3.5" />
                                Order Ready! Coming to your table now.
                              </span>
                            ) : (
                              <>
                                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
                                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                                  {minsLeft > 0
                                    ? `Est. Ready in ~${minsLeft} min`
                                    : "Finishing up shortly"}
                                </span>
                                <span className="text-[11px] font-medium text-zinc-500">
                                  Target: ~{targetClock}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {stages.map((stage, sIdx) => {
                              const done = sIdx <= activeIdx;
                              return (
                                <div key={stage.key} className="space-y-1">
                                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200">
                                    {done && <div className="motion-fill h-full bg-amber-500" />}
                                  </div>
                                  <p
                                    className={cn(
                                      "text-[10px] font-medium text-center",
                                      done ? "text-zinc-800" : "text-zinc-400"
                                    )}
                                  >
                                    {stage.label}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="mt-3 divide-y divide-zinc-100 border-t border-zinc-100">
                      {order.items.map((oi) => (
                        <div
                          key={oi.id}
                          className="flex items-center justify-between py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-zinc-800">
                              {oi.quantity}× {oi.nameSnapshot}
                            </span>
                            {oi.notes && (
                              <p className="text-[11px] text-zinc-500">
                                Note: {oi.notes}
                              </p>
                            )}
                          </div>
                          <span className="font-medium text-zinc-700">
                            {formatCurrency(
                              oi.unitPrice * oi.quantity,
                              currency
                            )}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-2 space-y-1 border-t border-zinc-100 pt-2 text-xs">
                      {order.discountAmount > 0 && (
                        <div className="flex items-center justify-between text-emerald-700">
                          <span>Loyalty Reward Discount</span>
                          <span>
                            -{formatCurrency(order.discountAmount, currency)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between font-bold text-zinc-900">
                        <span>Total</span>
                        <span>{formatCurrency(order.totalAmount, currency)}</span>
                      </div>
                      {order.paidAmount > 0 && (
                        <div className="flex items-center justify-between text-emerald-700">
                          <span>Paid so far</span>
                          <span>{formatCurrency(order.paidAmount, currency)}</span>
                        </div>
                      )}
                    </div>

                    {order.pendingAmount > 0 && (
                      <p className="mt-2 text-xs font-semibold text-sky-800">
                        {formatCurrency(order.pendingAmount, currency)} waiting for staff to confirm
                      </p>
                    )}

                    {order.remainingAmount - order.pendingAmount > 0.01 && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-amber-50/70 px-3 py-2">
                        <span className="text-xs font-semibold text-amber-900">
                          Due: {formatCurrency(order.remainingAmount - order.pendingAmount, currency)}
                        </span>
                        <Button
                          size="sm"
                          onClick={() =>
                            setCheckoutOrder({
                              ...order,
                              remainingAmount: order.remainingAmount - order.pendingAmount,
                            })
                          }
                          className="h-8 gap-1.5"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Pay &amp; Split Bill
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "rewards" && (
          <GuestRewardsPanel
            slug={slug}
            token={token}
            guestEmail={resolveEmail(guestEmail)}
            onEmailChange={handleGuestEmailChange}
            loyaltyStatus={loyaltyStatus}
            onStatusLoaded={setLoyaltyStatus}
            onApplyRewardToCart={() => {
              setRedeemReward(true);
              setActiveTab("menu");
              setCartOpen(true);
            }}
          />
        )}

        {activeTab === "games" && (
          <GuestGamesPanel
            slug={slug}
            token={token}
            tableId={data.table.id}
            tableNumber={data.table.tableNumber}
            sessions={data.gameSessions}
            onRefresh={refreshLiveStatus}
          />
        )}

        {activeTab === "feedback" && (
          <GuestFeedbackPanel
            slug={slug}
            token={token}
            tableNumber={data.table.tableNumber}
            reviewStats={data.reviewStats}
            recentReviews={data.recentReviews}
            publicReviewsEnabled={data.restaurant.publicReviewsEnabled !== false}
            onRefresh={refreshLiveStatus}
          />
        )}

        {activeTab === "assist" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
              <h2 className="text-sm font-bold text-zinc-900">
                One-Tap Table Assistance
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Need anything? Tap a button below and our staff will come to
                Table {data.table.tableNumber}.
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <Button
                  variant="outline"
                  onClick={() => void handleServiceRequest("WAITER_CALL")}
                  isLoading={sendingRequest === "WAITER_CALL"}
                >
                  <BellRing className="h-4 w-4 text-amber-600" />
                  Call Waiter
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void handleServiceRequest("WATER")}
                  isLoading={sendingRequest === "WATER"}
                >
                  <GlassWater className="h-4 w-4 text-sky-600" />
                  Need Water
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void handleServiceRequest("CUTLERY")}
                  isLoading={sendingRequest === "CUTLERY"}
                >
                  <Utensils className="h-4 w-4 text-zinc-700" />
                  Extra Cutlery
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void handleServiceRequest("BILL")}
                  isLoading={sendingRequest === "BILL"}
                >
                  <Receipt className="h-4 w-4 text-emerald-600" />
                  Request Bill
                </Button>
              </div>

              <div className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={customAssistMsg}
                  onChange={(e) => setCustomAssistMsg(e.target.value)}
                  placeholder="Custom request (e.g. extra napkins, baby chair)..."
                  className="flex-1 rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
                />
                <Button
                  size="sm"
                  disabled={!customAssistMsg.trim()}
                  isLoading={sendingRequest === "OTHER"}
                  onClick={() =>
                    void handleServiceRequest("OTHER", customAssistMsg)
                  }
                >
                  Send
                </Button>
              </div>
            </div>

            {data.serviceRequests.length > 0 && (
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Recent Requests
                </h3>
                <div className="mt-2 space-y-2">
                  {data.serviceRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-zinc-800">
                          {req.type.replaceAll("_", " ")}
                        </p>
                        {req.message && (
                          <p className="text-[11px] text-zinc-500">
                            {req.message}
                          </p>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        <CheckCircle2 className="h-3 w-3" />
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* AI Menu Assistant Chat */}
      {data.restaurant.aiMenuEnabled !== false && (
        <GuestAiMenuChat
          restaurantName={data.restaurant.name}
          currency={currency}
          items={data.items}
          hasCartItems={totalCartItems > 0}
          onQuickAdd={quickAddSingleItem}
          onOpenDetails={openItemModal}
        />
      )}

      {/* Sticky Bottom Cart Bar */}
      {totalCartItems > 0 && (
        <div ref={exitMotion} className="motion-slide-up fixed inset-x-0 bottom-4 z-40 mx-auto max-w-3xl px-4">
          <button
            data-cart-target
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-zinc-900 px-5 py-3.5 text-white shadow-xl hover:bg-zinc-800 transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <span key={totalCartItems} className="motion-pop flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500 text-xs font-bold text-zinc-950">
                {totalCartItems}
              </span>
              <span className="text-sm font-semibold">View Order Cart</span>
            </div>
            <span className="text-sm font-bold text-amber-400">
              <AnimatedCounter value={formatCurrency(cartTotal, currency)} />
            </span>
          </button>
        </div>
      )}

      {/* Dish Customization Modal */}
      {selectedItem && (
        <div ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  {selectedItem.name}
                </h2>
                <p className="mt-0.5 text-sm font-semibold text-amber-700">
                  {formatCurrency(selectedItem.basePrice, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedItem.description && (
              <p className="mt-2 text-xs text-zinc-600">
                {selectedItem.description}
              </p>
            )}

            {selectedItem.variants.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Choose Size / Variant
                </p>
                <div className="mt-2 space-y-1.5">
                  {selectedItem.variants.map((v) => (
                    <label
                      key={v.id}
                      className={cn(
                        "flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs",
                        selectedVariantId === v.id
                          ? "border-amber-600 bg-amber-50/70 font-semibold"
                          : "border-zinc-200"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="variant"
                          checked={selectedVariantId === v.id}
                          onChange={() => setSelectedVariantId(v.id)}
                        />
                        {v.name}
                      </span>
                      <span>
                        {v.priceDelta >= 0 ? "+" : ""}
                        {formatCurrency(v.priceDelta, currency)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {selectedItem.modifiers.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Add-ons &amp; Modifiers
                </p>
                <div className="mt-2 space-y-1.5">
                  {selectedItem.modifiers.map((mod) => (
                    <label
                      key={mod.id}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-200 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedModifierIds.includes(mod.id)}
                          onChange={() => toggleModifier(mod.id)}
                        />
                        {mod.name}
                        <span className="text-[10px] text-zinc-400">
                          ({mod.groupName})
                        </span>
                      </span>
                      <span>+{formatCurrency(mod.priceDelta, currency)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <label className="text-xs font-semibold text-zinc-700">
                Special Instructions (optional)
              </label>
              <input
                type="text"
                value={itemNotes}
                onChange={(e) => setItemNotes(e.target.value)}
                placeholder="e.g. No onions, less spicy..."
                className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
              />
            </div>

            <div className="mt-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-zinc-200 px-2 py-1">
                <button
                  type="button"
                  onClick={() => setItemQuantity((q) => Math.max(1, q - 1))}
                  className="p-1 text-zinc-600"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-6 text-center text-sm font-bold">
                  {itemQuantity}
                </span>
                <button
                  type="button"
                  onClick={() => setItemQuantity((q) => Math.min(50, q + 1))}
                  className="p-1 text-zinc-600"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <Button className="flex-1" onClick={addSelectedItemToCart}>
                <ShoppingBag className="h-4 w-4" />
                Add to Order
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 sm:items-center sm:p-4">
          <form
            onSubmit={handlePlaceOrder}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-zinc-900">
                Your Table {data.table.tableNumber} Order
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 divide-y divide-zinc-100">
              {cart.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-zinc-900">
                      {entry.name}
                    </p>
                    {entry.variantName && (
                      <p className="text-[11px] text-zinc-500">
                        Variant: {entry.variantName}
                      </p>
                    )}
                    {entry.modifierNames.length > 0 && (
                      <p className="text-[11px] text-zinc-500">
                        Add-ons: {entry.modifierNames.join(", ")}
                      </p>
                    )}
                    {entry.notes && (
                      <p className="text-[11px] text-amber-700">
                        Note: {entry.notes}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs font-medium text-zinc-700">
                      {formatCurrency(
                        entry.unitPrice * entry.quantity,
                        currency
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 px-2 py-1">
                    <button
                      type="button"
                      onClick={() => updateCartQty(entry.key, -1)}
                      className="p-0.5 text-zinc-600"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold">
                      <span key={entry.quantity} className="motion-pop inline-block">{entry.quantity}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(entry.key, 1)}
                      className="p-0.5 text-zinc-600"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-2 border-t border-zinc-200 pt-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={guestName}
                  required
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your name"
                  className="rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
                />
                <SmartEmailInput
                  value={guestEmail}
                  onChange={setGuestEmail}
                  onBlur={() => void refreshLoyalty(resolveEmail(guestEmail))}
                  placeholder="Email for 10 loyalty pts (optional)"
                />
              </div>
              {loyaltyStatus?.canRedeem && (
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-900">
                    <Gift className="h-3.5 w-3.5 text-emerald-600" />
                    Redeem 50 pts for 15% off ({loyaltyStatus.loyaltyPoints} pts available)
                  </span>
                  <input
                    type="checkbox"
                    checked={redeemReward}
                    onChange={(e) => setRedeemReward(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              )}
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Order notes for kitchen/staff..."
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
              />
            </div>

            <div className="mt-4 space-y-1 rounded-xl bg-zinc-50 p-3 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span>{formatCurrency(cartSubtotal, currency)}</span>
              </div>
              {cartDiscount > 0 && (
                <div className="flex justify-between font-semibold text-emerald-700">
                  <span>Loyalty Reward (15% off · -50 pts)</span>
                  <span>-{formatCurrency(cartDiscount, currency)}</span>
                </div>
              )}
              {cartTax > 0 && (
                <div className="flex justify-between text-zinc-600">
                  <span>Tax ({data.restaurant.taxRate}%)</span>
                  <span>{formatCurrency(cartTax, currency)}</span>
                </div>
              )}
              {cartService > 0 && (
                <div className="flex justify-between text-zinc-600">
                  <span>
                    Service Charge ({data.restaurant.serviceChargeRate}%)
                  </span>
                  <span>{formatCurrency(cartService, currency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-sm font-bold text-zinc-900">
                <span>Total</span>
                <span>{formatCurrency(cartTotal, currency)}</span>
              </div>
              {cartEstimatedMinutes > 0 && (
                <div className="flex items-center justify-between pt-1 text-xs font-medium text-amber-800">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    Estimated Prep Time
                  </span>
                  <span>~{cartEstimatedMinutes} mins</span>
                </div>
              )}
            </div>

            <Button
              type="submit"
              className="mt-4 w-full"
              size="lg"
              isLoading={submittingOrder}
            >
              Place Order ({formatCurrency(cartTotal, currency)})
            </Button>
          </form>
        </div>
      )}

      {/* Guest Bill Split & Self-Checkout Modal */}
      {checkoutOrder && (
        <GuestCheckoutModal
          key={checkoutOrder.id}
          slug={slug}
          token={token}
          currency={currency}
          defaultEmail={checkoutOrder.guestEmail ?? ""}
          acceptedPaymentMethods={data.restaurant.acceptedPaymentMethods}
          walletDetails={{
            bankAccountTitle: data.restaurant.bankAccountTitle,
            bankIban: data.restaurant.bankIban,
            easypaisaNumber: data.restaurant.easypaisaNumber,
            jazzcashNumber: data.restaurant.jazzcashNumber,
          }}
          order={checkoutOrder}
          onClose={() => setCheckoutOrder(null)}
          onSuccess={refreshLiveStatus}
          onLeaveReview={() => setActiveTab("feedback")}
        />
      )}

      {/* Wi-Fi Modal */}
      {wifiOpen && data.restaurant.wifiSsid && (
        <div ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-zinc-900">
                <Wifi className="h-4 w-4 text-amber-600" />
                Guest Wi-Fi
              </h3>
              <button
                type="button"
                onClick={() => setWifiOpen(false)}
                className="rounded-xl p-1 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2 rounded-2xl bg-zinc-50 p-3.5 text-xs">
              <div>
                <p className="text-zinc-500">Network Name (SSID)</p>
                <p className="font-mono text-sm font-bold text-zinc-900">
                  {data.restaurant.wifiSsid}
                </p>
              </div>
              {data.restaurant.wifiPassword && (
                <div>
                  <p className="text-zinc-500">Password</p>
                  <p className="font-mono text-sm font-bold text-zinc-900">
                    {data.restaurant.wifiPassword}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <BilingualGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guide={GUEST_TABLE_APP_GUIDE}
        images={data.restaurant.guestGuideImages}
      />
    </div>
  );
}
