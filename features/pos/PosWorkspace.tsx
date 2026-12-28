"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OrderType, PaymentMethod } from "@prisma/client";
import {
  Barcode,
  CheckCircle2,
  ChefHat,
  CreditCard,
  Heart,
  History,
  Keyboard,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  PauseCircle,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import {
  calculatePosLineTotal,
  calculatePosTotals,
  PKR_QUICK_AMOUNTS,
  splitAmountEqually,
} from "@/lib/pos-calc";
import { cn, formatCurrency } from "@/lib/utils";
import type { getPosBootstrapData } from "@/services/pos.service";

export type PosBootstrap = Awaited<ReturnType<typeof getPosBootstrapData>>;
type PosMenuItem = PosBootstrap["menuItems"][number];
type PosCombo = PosBootstrap["combos"][number];

interface CartLine {
  uid: string;
  menuItemId?: string | null;
  comboDealId?: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
  variantName?: string | null;
  variantDelta?: number;
  modifiers?: Array<{ name: string; priceDelta: number }>;
  notes?: string | null;
}

interface ReceiptPreviewData {
  orderNumber: string;
  receiptNumber: string | null;
  orderType: string;
  guestName: string;
  tableNumber?: string | null;
  createdAt: string;
  items: CartLine[];
  totals: ReturnType<typeof calculatePosTotals>;
  payments: Array<{ method: string; amount: number; splitLabel?: string }>;
}

const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: "CASH", label: "Cash" },
  { id: "CARD", label: "Card" },
  { id: "JAZZCASH", label: "JazzCash" },
  { id: "EASYPAISA", label: "Easypaisa" },
  { id: "BANK_TRANSFER", label: "Bank" },
];

export function PosWorkspace({ initialData }: { initialData: PosBootstrap }) {
  const { toast } = useToast();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [data, setData] = useState<PosBootstrap>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Catalog Filters
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [favourites, setFavourites] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = window.localStorage.getItem("tableos_pos_favs");
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  // Active Order / Cart State
  const [orderType, setOrderType] = useState<OrderType>("DINE_IN");
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [resumedHoldId, setResumedHoldId] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);

  // Discounts & Tip
  const [discountType, setDiscountType] = useState<"NONE" | "FIXED" | "PERCENT">("NONE");
  const [discountValue, setDiscountValue] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [tipAmount, setTipAmount] = useState("");

  // Modals
  const [customizingItem, setCustomizingItem] = useState<PosMenuItem | null>(null);
  const [customVariantId, setCustomVariantId] = useState<string>("");
  const [customModIds, setCustomModIds] = useState<string[]>([]);
  const [customNotes, setCustomNotes] = useState("");
  const [customQty, setCustomQty] = useState(1);

  const [showTableModal, setShowTableModal] = useState(false);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreviewData | null>(null);

  // Checkout & Split Bill State
  const [submitting, setSubmitting] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [cashReceived, setCashReceived] = useState("");
  const [splitMode, setSplitMode] = useState(false);
  const [splitParts, setSplitParts] = useState(2);
  const [splitMethods, setSplitMethods] = useState<PaymentMethod[]>([
    "CASH",
    "CARD",
  ]);

  const currency = data.restaurant.currency;
  const selectedTable = useMemo(
    () => data.tables.find((t) => t.id === selectedTableId) ?? null,
    [data.tables, selectedTableId]
  );
  const selectedCustomer = useMemo(
    () => data.customers.find((c) => c.id === selectedCustomerId) ?? null,
    [data.customers, selectedCustomerId]
  );

  const totals = useMemo(
    () =>
      calculatePosTotals({
        lines: cart.map((line) => ({
          unitPrice: line.unitPrice,
          quantity: line.quantity,
          variantDelta: line.variantDelta ?? 0,
          modifiersTotal: (line.modifiers ?? []).reduce(
            (s, m) => s + Number(m.priceDelta || 0),
            0
          ),
        })),
        discountType,
        discountValue: Number(discountValue) || 0,
        taxRatePercent: data.restaurant.taxRate,
        serviceChargePercent:
          orderType === "DINE_IN" ? data.restaurant.serviceChargeRate : 0,
        deliveryFee:
          orderType === "DELIVERY" ? data.restaurant.defaultDeliveryFee : 0,
        tipAmount: Number(tipAmount) || 0,
        cashReceived: Number(cashReceived) || 0,
      }),
    [
      cart,
      discountType,
      discountValue,
      data.restaurant.taxRate,
      data.restaurant.serviceChargeRate,
      data.restaurant.defaultDeliveryFee,
      orderType,
      tipAmount,
      cashReceived,
    ]
  );

  // Sync live cart to Customer-Facing Display via localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        "tableos_pos_customer_display",
        JSON.stringify({
          restaurantName: data.restaurant.name,
          logoUrl: data.restaurant.logoUrl,
          currency,
          orderType,
          tableNumber: selectedTable?.number ?? null,
          guestName: guestName || selectedCustomer?.name || "Welcome Guest",
          items: cart.map((l) => ({
            name: l.variantName ? `${l.name} (${l.variantName})` : l.name,
            quantity: l.quantity,
            total: calculatePosLineTotal({
              unitPrice: l.unitPrice,
              quantity: l.quantity,
              variantDelta: l.variantDelta,
              modifiersTotal: (l.modifiers ?? []).reduce(
                (s, m) => s + m.priceDelta,
                0
              ),
            }),
          })),
          totals,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [cart, totals, data.restaurant, currency, orderType, selectedTable, guestName, selectedCustomer]);

  const refreshPos = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/pos", { cache: "no-store" });
      if (res.ok) {
        const fresh = (await res.json()) as PosBootstrap;
        setData(fresh);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const toggleFavourite = (id: string) => {
    setFavourites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem("tableos_pos_favs", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const addSimpleItem = (item: PosMenuItem) => {
    if (!item.isAvailable) {
      toast({ variant: "error", title: `${item.name} is currently unavailable` });
      return;
    }
    if (item.variants.length > 0 || item.modifiers.length > 0) {
      setCustomizingItem(item);
      setCustomVariantId(item.variants[0]?.id ?? "");
      setCustomModIds([]);
      setCustomNotes("");
      setCustomQty(1);
      return;
    }
    setCart((prev) => {
      const existing = prev.find(
        (l) => l.menuItemId === item.id && !l.variantName && !l.modifiers?.length && !l.notes
      );
      if (existing) {
        return prev.map((l) =>
          l.uid === existing.uid ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          uid: `${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          menuItemId: item.id,
          name: item.name,
          unitPrice: item.basePrice,
          quantity: 1,
        },
      ];
    });
  };

  const addComboToCart = (combo: PosCombo) => {
    setCart((prev) => {
      const existing = prev.find((l) => l.comboDealId === combo.id);
      if (existing) {
        return prev.map((l) =>
          l.uid === existing.uid ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          uid: `combo-${combo.id}-${Date.now()}`,
          comboDealId: combo.id,
          name: combo.name,
          unitPrice: combo.comboPrice,
          quantity: 1,
          notes: combo.items.map((i) => `${i.quantity}x ${i.name}`).join(", "),
        },
      ];
    });
    toast({ variant: "success", title: `Added ${combo.name}` });
  };

  const confirmCustomItem = () => {
    if (!customizingItem) return;
    const variant = customizingItem.variants.find((v) => v.id === customVariantId);
    const modifiers = customizingItem.modifiers
      .filter((m) => customModIds.includes(m.id))
      .map((m) => ({ name: m.name, priceDelta: m.priceDelta }));

    setCart((prev) => [
      ...prev,
      {
        uid: `${customizingItem.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        menuItemId: customizingItem.id,
        name: customizingItem.name,
        unitPrice: customizingItem.basePrice,
        quantity: customQty,
        variantName: variant?.name ?? null,
        variantDelta: variant?.priceDelta ?? 0,
        modifiers,
        notes: customNotes.trim() || null,
      },
    ]);
    setCustomizingItem(null);
  };

  const clearCart = () => {
    setCart([]);
    setSelectedTableId("");
    setSelectedCustomerId("");
    setGuestName("");
    setGuestEmail("");
    setDeliveryAddress("");
    setDeliveryPhone("");
    setOrderNotes("");
    setResumedHoldId(null);
    setDiscountType("NONE");
    setDiscountValue("");
    setDiscountReason("");
    setTipAmount("");
    setCashReceived("");
    setSplitMode(false);
  };

  const submitOrder = async (mode: "HOLD" | "SEND_TO_KITCHEN" | "CHECKOUT") => {
    if (cart.length === 0) {
      toast({ variant: "info", title: "Cart is empty" });
      return;
    }
    if (orderType === "DINE_IN" && mode === "SEND_TO_KITCHEN" && !selectedTableId) {
      toast({
        variant: "info",
        title: "Select a table for Dine-in order",
      });
      setShowTableModal(true);
      return;
    }

    const paymentsPayload =
      mode === "CHECKOUT"
        ? splitMode
          ? splitAmountEqually(totals.outstandingAmount, splitParts).map(
              (amt, idx) => ({
                method: splitMethods[idx] ?? "CASH",
                amount: amt,
                splitLabel: `Split ${idx + 1}/${splitParts}`,
              })
            )
          : [
              {
                method: payMethod,
                amount: totals.outstandingAmount,
              },
            ]
        : undefined;

    setSubmitting(true);
    try {
      const res = await fetch("/api/pos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_order",
          orderType,
          mode,
          tableId: orderType === "DINE_IN" ? selectedTableId || null : null,
          customerId: selectedCustomerId || null,
          guestName: guestName || selectedCustomer?.name || "Walk-in Guest",
          guestEmail: guestEmail || selectedCustomer?.email || null,
          deliveryAddress: orderType === "DELIVERY" ? deliveryAddress : null,
          deliveryPhone: orderType === "DELIVERY" ? deliveryPhone : null,
          deliveryFee:
            orderType === "DELIVERY" ? data.restaurant.defaultDeliveryFee : 0,
          discountType,
          discountValue: Number(discountValue) || 0,
          discountReason: discountReason || null,
          tipAmount: Number(tipAmount) || 0,
          notes: orderNotes || null,
          holdReference:
            mode === "HOLD"
              ? guestName || selectedTable?.number || "Held Order"
              : null,
          existingOrderId: resumedHoldId,
          items: cart.map((l) => ({
            menuItemId: l.menuItemId ?? null,
            comboDealId: l.comboDealId ?? null,
            name: l.name,
            unitPrice: l.unitPrice,
            quantity: l.quantity,
            variantName: l.variantName ?? null,
            variantDelta: l.variantDelta ?? 0,
            modifiers: l.modifiers ?? [],
            notes: l.notes ?? null,
          })),
          payments: paymentsPayload,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "POS action failed",
          description: json?.error?.message ?? "Please retry.",
        });
        return;
      }

      if (mode === "CHECKOUT") {
        setReceiptPreview({
          orderNumber: json.order.orderNumber,
          receiptNumber: json.receiptNumber,
          orderType,
          guestName: guestName || selectedCustomer?.name || "Walk-in Guest",
          tableNumber: selectedTable?.number ?? null,
          createdAt: new Date().toISOString(),
          items: [...cart],
          totals: { ...totals, ...(json.totals ?? {}), changeReturned: totals.changeReturned },
          payments: paymentsPayload ?? [],
        });
        setShowCheckoutModal(false);
        toast({
          variant: "success",
          title: `Order #${json.order.orderNumber} paid & completed!`,
        });
      } else if (mode === "HOLD") {
        toast({
          variant: "success",
          title: `Order #${json.order.orderNumber} saved on hold`,
        });
      } else {
        toast({
          variant: "success",
          title: `Order #${json.order.orderNumber} sent to Kitchen!`,
        });
      }

      clearCart();
      await refreshPos();
    } finally {
      setSubmitting(false);
    }
  };

  const resumeHeldOrder = (held: PosBootstrap["heldOrders"][number]) => {
    setCart(
      held.items.map((it) => ({
        uid: `${it.id}-${Date.now()}`,
        menuItemId: it.menuItemId,
        comboDealId: it.comboDealId,
        name: it.name,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        notes: it.notes,
      }))
    );
    setOrderType(held.orderType);
    setSelectedTableId(held.tableId ?? "");
    setGuestName(held.guestName ?? "");
    setResumedHoldId(held.id);
    setShowHeldModal(false);
    toast({ variant: "success", title: `Resumed ${held.reference}` });
  };

  const cancelHold = async (orderId: string) => {
    const res = await fetch("/api/pos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel_hold", orderId }),
    });
    if (res.ok) {
      toast({ variant: "success", title: "Held order removed" });
      await refreshPos();
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        void submitOrder("HOLD");
      } else if (e.key === "F6") {
        e.preventDefault();
        setShowHeldModal(true);
      } else if (e.key === "F7") {
        e.preventDefault();
        setShowDiscountModal(true);
      } else if (e.key === "F8") {
        e.preventDefault();
        void submitOrder("SEND_TO_KITCHEN");
      } else if (e.key === "F9") {
        e.preventDefault();
        if (cart.length > 0) setShowCheckoutModal(true);
      } else if (e.key === "Escape") {
        setShowTableModal(false);
        setShowCustomerModal(false);
        setShowHeldModal(false);
        setShowHistoryModal(false);
        setShowDiscountModal(false);
        setShowCheckoutModal(false);
        setShowShortcutsModal(false);
        setCustomizingItem(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.menuItems.filter((item) => {
      if (selectedCategory === "FAV" && !favourites.includes(item.id)) return false;
      if (
        selectedCategory !== "ALL" &&
        selectedCategory !== "FAV" &&
        selectedCategory !== "COMBOS" &&
        item.categoryId !== selectedCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q)
      );
    });
  }, [data.menuItems, search, selectedCategory, favourites]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && rootRef.current) {
      void rootRef.current.requestFullscreen?.();
      setFullscreen(true);
    } else if (document.fullscreenElement) {
      void document.exitFullscreen?.();
      setFullscreen(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className={cn(
        "flex flex-col gap-3",
        fullscreen && "h-screen overflow-hidden bg-[#f8f7f4] p-4"
      )}
    >
      {/* POS Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
            <ShoppingBag className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-zinc-900">
              Point of Sale (POS)
            </h2>
            <p className="text-[11px] text-zinc-500">
              {data.restaurant.name} · {currency} · Tax {data.restaurant.taxRate}%
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowHeldModal(true)}
            leftIcon={<PauseCircle className="h-3.5 w-3.5 text-amber-600" />}
          >
            Held ({data.heldOrders.length})
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowHistoryModal(true)}
            leftIcon={<History className="h-3.5 w-3.5" />}
          >
            History
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              window.open("/pos/display", "tableos-cfd", "width=900,height=650")
            }
            leftIcon={<Monitor className="h-3.5 w-3.5" />}
          >
            <span className="hidden sm:inline">Customer Screen</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowShortcutsModal(true)}
            leftIcon={<Keyboard className="h-3.5 w-3.5" />}
          >
            <span className="hidden sm:inline">Keys</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void refreshPos()}
            aria-label="Refresh POS"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* Main Split Layout: 65% Catalog | 35% Cart */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 min-h-[calc(100vh-14rem)]">
        {/* LEFT SECTION — Catalog & Categories (65%) */}
        <div className="lg:col-span-8 flex flex-col gap-3 min-w-0">
          {/* Search / Barcode Bar */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredItems.length === 1) {
                    e.preventDefault();
                    addSimpleItem(filteredItems[0]);
                    setSearch("");
                  }
                }}
                placeholder="Search dish, category, or scan barcode (F2)..."
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-9 text-xs font-medium outline-none focus:border-amber-500 shadow-2xs"
              />
              <Barcode className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" />
            </div>
          </div>

          {/* Scrollable Category Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: "ALL", label: "All Items" },
              { id: "FAV", label: `Favourites (${favourites.length})` },
              { id: "COMBOS", label: `Combos (${data.combos.length})` },
              ...data.categories.map((c) => ({ id: c.id, label: c.name })),
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={cn(
                  "shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                  selectedCategory === cat.id
                    ? "border-zinc-900 bg-zinc-900 text-white shadow-xs"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                )}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Product / Combo Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 overflow-y-auto pr-0.5 max-h-[68vh]">
            {selectedCategory === "COMBOS" ? (
              data.combos.map((combo) => (
                <button
                  key={combo.id}
                  type="button"
                  onClick={() => addComboToCart(combo)}
                  className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-amber-50/40 p-3 text-left hover:border-amber-500 hover:bg-amber-50 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <div>
                    <Badge variant="warning" className="text-[9px] mb-1.5">
                      COMBO DEAL
                    </Badge>
                    <p className="text-xs font-bold text-zinc-900 line-clamp-2">
                      {combo.name}
                    </p>
                    <p className="mt-1 text-[10px] text-zinc-500 line-clamp-2">
                      {combo.items.map((i) => `${i.quantity}x ${i.name}`).join(" + ")}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-800">
                      {formatCurrency(combo.comboPrice, currency)}
                    </span>
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-white">
                      <Plus className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>
              ))
            ) : filteredItems.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-zinc-200 bg-white p-10 text-center text-xs text-zinc-500">
                No menu items match your search.
              </div>
            ) : (
              filteredItems.map((item) => {
                const inCartQty = cart
                  .filter((l) => l.menuItemId === item.id)
                  .reduce((s, l) => s + l.quantity, 0);
                const isFav = favourites.includes(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => addSimpleItem(item)}
                    className={cn(
                      "group relative flex flex-col justify-between rounded-2xl border bg-white p-2.5 text-left transition-all cursor-pointer select-none",
                      item.isAvailable
                        ? "border-zinc-200 hover:border-amber-400 hover:shadow-xs active:scale-[0.98]"
                        : "border-zinc-200/70 opacity-60 cursor-not-allowed"
                    )}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavourite(item.id);
                      }}
                      aria-label="Toggle favourite"
                      className="absolute right-2 top-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-zinc-400 shadow-2xs hover:text-rose-500 cursor-pointer"
                    >
                      <Heart
                        className={cn(
                          "h-3.5 w-3.5",
                          isFav && "fill-rose-500 text-rose-500"
                        )}
                      />
                    </button>

                    {inCartQty > 0 && (
                      <span className="absolute left-2 top-2 z-10 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-600 px-1.5 text-[10px] font-extrabold text-white shadow-sm">
                        {inCartQty}
                      </span>
                    )}

                    <div>
                      <div className="mb-2 flex h-24 w-full items-center justify-center overflow-hidden rounded-xl bg-zinc-100">
                        {item.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <UtensilsCrossed className="h-7 w-7 text-zinc-300" />
                        )}
                      </div>
                      <p className="text-xs font-bold text-zinc-900 leading-snug line-clamp-2">
                        {item.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {!item.isAvailable && (
                          <Badge variant="danger" className="text-[9px] px-1.5 py-0">
                            Out
                          </Badge>
                        )}
                        {item.isFeatured && (
                          <Badge variant="warning" className="text-[9px] px-1.5 py-0">
                            Popular
                          </Badge>
                        )}
                        {(item.variants.length > 0 || item.modifiers.length > 0) && (
                          <Badge variant="neutral" className="text-[9px] px-1.5 py-0">
                            Options
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-zinc-900">
                        {formatCurrency(item.basePrice, currency)}
                      </span>
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 group-hover:bg-amber-600 group-hover:text-white transition-colors">
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT SECTION — Active Order Cart (35%) */}
        <div className="lg:col-span-4 flex flex-col rounded-2xl border border-zinc-200 bg-white shadow-xs overflow-hidden max-h-[80vh]">
          {/* Order Type Switcher */}
          <div className="border-b border-zinc-100 p-3 space-y-2.5 bg-[#fcfaf7]">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-100 p-1">
              {(
                [
                  { id: "DINE_IN", label: "Dine-In" },
                  { id: "TAKEAWAY", label: "Takeaway" },
                  { id: "DELIVERY", label: "Delivery" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOrderType(t.id)}
                  className={cn(
                    "rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer",
                    orderType === t.id
                      ? "bg-white text-zinc-900 shadow-2xs"
                      : "text-zinc-500 hover:text-zinc-800"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {orderType === "DINE_IN" && (
                <button
                  type="button"
                  onClick={() => setShowTableModal(true)}
                  className="flex h-8 flex-1 items-center justify-between rounded-xl border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 hover:border-amber-400 cursor-pointer"
                >
                  <span className="truncate">
                    {selectedTable
                      ? `Table ${selectedTable.number} (${selectedTable.zone})`
                      : "Select Table..."}
                  </span>
                  <Sparkles className="h-3 w-3 text-amber-600 shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCustomerModal(true)}
                className="flex h-8 flex-1 items-center justify-between rounded-xl border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 hover:border-amber-400 cursor-pointer"
              >
                <span className="truncate">
                  {selectedCustomer?.name || guestName || "Walk-in Guest"}
                </span>
                <User className="h-3 w-3 text-zinc-400 shrink-0" />
              </button>
            </div>

            {orderType === "DELIVERY" && (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={deliveryPhone}
                  onChange={(e) => setDeliveryPhone(e.target.value)}
                  placeholder="Phone..."
                  className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] outline-none focus:border-amber-500"
                />
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Delivery address..."
                  className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] outline-none focus:border-amber-500"
                />
              </div>
            )}
          </div>

          {/* Scrollable Cart Lines */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {cart.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center text-center text-xs text-zinc-400">
                <ShoppingBag className="h-8 w-8 mb-2 opacity-40" />
                <p className="font-semibold text-zinc-500">Cart is empty</p>
                <p className="text-[11px]">Tap dishes on the left to start billing.</p>
              </div>
            ) : (
              cart.map((line) => {
                const lineTotal = calculatePosLineTotal({
                  unitPrice: line.unitPrice,
                  quantity: line.quantity,
                  variantDelta: line.variantDelta,
                  modifiersTotal: (line.modifiers ?? []).reduce(
                    (s, m) => s + m.priceDelta,
                    0
                  ),
                });
                return (
                  <div
                    key={line.uid}
                    className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-2.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-zinc-900 leading-tight">
                          {line.name}
                          {line.variantName ? ` (${line.variantName})` : ""}
                        </p>
                        {line.modifiers && line.modifiers.length > 0 && (
                          <p className="text-[10px] text-zinc-500">
                            + {line.modifiers.map((m) => m.name).join(", ")}
                          </p>
                        )}
                        {line.notes && (
                          <p className="text-[10px] italic text-amber-700">
                            {line.notes}
                          </p>
                        )}
                      </div>
                      <span className="font-extrabold text-zinc-900 shrink-0">
                        {formatCurrency(lineTotal, currency)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              line.quantity <= 1
                                ? prev.filter((l) => l.uid !== line.uid)
                                : prev.map((l) =>
                                    l.uid === line.uid
                                      ? { ...l, quantity: l.quantity - 1 }
                                      : l
                                  )
                            )
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-zinc-100 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center text-[11px] font-bold">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((l) =>
                                l.uid === line.uid
                                  ? { ...l, quantity: l.quantity + 1 }
                                  : l
                              )
                            )
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-zinc-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) => prev.filter((l) => l.uid !== line.uid))
                        }
                        className="rounded-md p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Sticky Financial Summary & Primary Actions */}
          <div className="border-t border-zinc-200 bg-white p-3 space-y-2.5">
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between text-zinc-500">
                <span>Subtotal ({totals.itemCount} items)</span>
                <span className="font-semibold text-zinc-800">
                  {formatCurrency(totals.subtotal, currency)}
                </span>
              </div>
              {totals.totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-semibold">
                    -{formatCurrency(totals.totalDiscount, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-zinc-500">
                <span>
                  {data.restaurant.taxLabel} ({data.restaurant.taxRate}%)
                </span>
                <span>{formatCurrency(totals.taxAmount, currency)}</span>
              </div>
              {totals.serviceCharge > 0 && (
                <div className="flex justify-between text-zinc-500">
                  <span>Service ({data.restaurant.serviceChargeRate}%)</span>
                  <span>{formatCurrency(totals.serviceCharge, currency)}</span>
                </div>
              )}
              {totals.deliveryFee > 0 && (
                <div className="flex justify-between text-zinc-500">
                  <span>Delivery</span>
                  <span>{formatCurrency(totals.deliveryFee, currency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-zinc-100 pt-1.5 text-sm font-extrabold text-zinc-900">
                <span>Grand Total</span>
                <span className="text-amber-700">
                  {formatCurrency(totals.grandTotal, currency)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={cart.length === 0 || submitting}
                onClick={() => setShowDiscountModal(true)}
                leftIcon={<Percent className="h-3 w-3" />}
              >
                Disc
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={cart.length === 0 || submitting}
                onClick={() => void submitOrder("HOLD")}
                leftIcon={<PauseCircle className="h-3 w-3" />}
              >
                Hold
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={cart.length === 0 || submitting}
                onClick={() => void submitOrder("SEND_TO_KITCHEN")}
                leftIcon={<ChefHat className="h-3 w-3" />}
              >
                KDS
              </Button>
            </div>

            <Button
              size="lg"
              variant="secondary"
              disabled={cart.length === 0 || submitting}
              onClick={() => {
                setCashReceived(String(totals.outstandingAmount));
                setShowCheckoutModal(true);
              }}
              className="w-full"
              leftIcon={<CreditCard className="h-4 w-4" />}
            >
              Checkout · {formatCurrency(totals.grandTotal, currency)}
            </Button>
          </div>
        </div>
      </div>

      {/* Product Customization Modal */}
      {customizingItem && (
        <Modal
          open
          size="md"
          onClose={() => setCustomizingItem(null)}
          title={customizingItem.name}
          description={`Base price: ${formatCurrency(customizingItem.basePrice, currency)}`}
          footer={
            <>
              <Button variant="outline" onClick={() => setCustomizingItem(null)}>
                Cancel
              </Button>
              <Button variant="secondary" onClick={confirmCustomItem}>
                Add {customQty} to Cart
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {customizingItem.variants.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Size / Variant
                </p>
                <div className="flex flex-wrap gap-2">
                  {customizingItem.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setCustomVariantId(v.id)}
                      className={cn(
                        "rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                        customVariantId === v.id
                          ? "border-amber-600 bg-amber-50 text-amber-900"
                          : "border-zinc-200 text-zinc-700"
                      )}
                    >
                      {v.name} {v.priceDelta > 0 ? `(+${v.priceDelta})` : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {customizingItem.modifiers.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Add-ons &amp; Toppings
                </p>
                <div className="flex flex-wrap gap-2">
                  {customizingItem.modifiers.map((m) => {
                    const checked = customModIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setCustomModIds((prev) =>
                            checked ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                          )
                        }
                        className={cn(
                          "rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                          checked
                            ? "border-amber-600 bg-amber-50 text-amber-900"
                            : "border-zinc-200 text-zinc-700"
                        )}
                      >
                        {m.name} (+{m.priceDelta})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 items-end">
              <div className="col-span-2 space-y-1">
                <label className="text-xs font-semibold text-zinc-600">
                  Kitchen Notes
                </label>
                <input
                  type="text"
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder="Less spicy, no onions..."
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-2 h-9">
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                  className="p-1 cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="text-xs font-bold">{customQty}</span>
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => q + 1)}
                  className="p-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Checkout & Split Bill Modal */}
      {showCheckoutModal && (
        <Modal
          open
          size="lg"
          onClose={() => setShowCheckoutModal(false)}
          title="POS Checkout & Payment"
          description={`Total Due: ${formatCurrency(totals.outstandingAmount, currency)}`}
          footer={
            <>
              <Button variant="outline" onClick={() => setShowCheckoutModal(false)}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                isLoading={submitting}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
                onClick={() => void submitOrder("CHECKOUT")}
              >
                Complete Payment ({formatCurrency(totals.outstandingAmount, currency)})
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-zinc-50 p-3 text-xs">
              <span className="font-semibold text-zinc-700">Payment Mode</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setSplitMode(false)}
                  className={cn(
                    "rounded-lg px-3 py-1 font-bold cursor-pointer",
                    !splitMode ? "bg-zinc-900 text-white" : "bg-white border border-zinc-200"
                  )}
                >
                  Single Payment
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSplitMode(true);
                    setSplitMethods(Array.from({ length: splitParts }, () => "CASH"));
                  }}
                  className={cn(
                    "rounded-lg px-3 py-1 font-bold cursor-pointer",
                    splitMode ? "bg-zinc-900 text-white" : "bg-white border border-zinc-200"
                  )}
                >
                  Split Bill
                </button>
              </div>
            </div>

            {!splitMode ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPayMethod(pm.id)}
                      className={cn(
                        "rounded-xl border py-2.5 text-xs font-bold cursor-pointer",
                        payMethod === pm.id
                          ? "border-amber-600 bg-amber-50 text-amber-900"
                          : "border-zinc-200 text-zinc-600"
                      )}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>

                {payMethod === "CASH" && (
                  <div className="space-y-2.5 rounded-2xl border border-zinc-200 bg-[#fcfaf7] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-zinc-700">
                        Cash Received ({currency})
                      </label>
                      <button
                        type="button"
                        onClick={() => setCashReceived(String(totals.outstandingAmount))}
                        className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                      >
                        Exact Amount
                      </button>
                    </div>
                    <input
                      type="number"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      className="h-11 w-full rounded-xl border border-zinc-200 bg-white px-3 text-base font-extrabold outline-none focus:border-amber-500"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {PKR_QUICK_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setCashReceived(String(amt))}
                          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-bold text-zinc-800 hover:bg-amber-50 cursor-pointer"
                        >
                          {amt.toLocaleString()}
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm font-extrabold text-emerald-800">
                      <span>Change Returned</span>
                      <span>{formatCurrency(totals.changeReturned, currency)}</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-zinc-600">Split into:</span>
                  {[2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        setSplitParts(n);
                        setSplitMethods(Array.from({ length: n }, () => "CASH"));
                      }}
                      className={cn(
                        "rounded-lg border px-3 py-1 font-bold cursor-pointer",
                        splitParts === n
                          ? "border-amber-600 bg-amber-50 text-amber-900"
                          : "border-zinc-200"
                      )}
                    >
                      {n} Guests
                    </button>
                  ))}
                </div>
                {splitAmountEqually(totals.outstandingAmount, splitParts).map(
                  (share, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-zinc-800">
                        Guest {idx + 1}: {formatCurrency(share, currency)}
                      </span>
                      <select
                        value={splitMethods[idx] ?? "CASH"}
                        onChange={(e) =>
                          setSplitMethods((prev) =>
                            prev.map((m, i) =>
                              i === idx ? (e.target.value as PaymentMethod) : m
                            )
                          )
                        }
                        className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs"
                      >
                        {PAYMENT_METHODS.map((pm) => (
                          <option key={pm.id} value={pm.id}>
                            {pm.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-600">Tip ({currency})</label>
                <input
                  type="number"
                  min={0}
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                  placeholder="0"
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-zinc-600">Receipt Email (Optional)</label>
                <input
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="guest@email.com"
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Table Selector Modal */}
      {showTableModal && (
        <Modal
          open
          size="lg"
          onClose={() => setShowTableModal(false)}
          title="Select Dining Table"
          description="Live table status from Floor Map"
        >
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {data.tables.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedTableId(t.id);
                  setShowTableModal(false);
                }}
                className={cn(
                  "rounded-2xl border p-3 text-left text-xs transition-colors cursor-pointer",
                  selectedTableId === t.id
                    ? "border-amber-600 bg-amber-50"
                    : t.status === "OCCUPIED"
                      ? "border-orange-200 bg-orange-50/50"
                      : t.status === "NEEDS_CLEANING"
                        ? "border-zinc-300 bg-zinc-100"
                        : "border-emerald-200 bg-emerald-50/40"
                )}
              >
                <p className="font-extrabold text-zinc-900">{t.number}</p>
                <p className="text-[10px] text-zinc-500">
                  {t.zone} · {t.capacity} seats
                </p>
                <p className="mt-1 text-[10px] font-semibold">
                  {t.status.replaceAll("_", " ")}
                </p>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {/* Customer Selector Modal */}
      {showCustomerModal && (
        <Modal
          open
          size="md"
          onClose={() => setShowCustomerModal(false)}
          title="Customer & Loyalty Lookup"
        >
          <div className="space-y-3">
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Or enter walk-in guest name..."
              className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
            />
            <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200">
              {data.customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCustomerId(c.id);
                    setGuestName(c.name ?? "");
                    setGuestEmail(c.email ?? "");
                    setShowCustomerModal(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-amber-50 cursor-pointer"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{c.name || "Guest"}</p>
                    <p className="text-[10px] text-zinc-500">{c.phone || c.email}</p>
                  </div>
                  <Badge variant="warning" className="text-[10px]">
                    {c.loyaltyPoints} pts
                  </Badge>
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Discount Modal */}
      {showDiscountModal && (
        <Modal
          open
          size="sm"
          onClose={() => setShowDiscountModal(false)}
          title="Apply Discount"
          footer={
            <Button variant="secondary" onClick={() => setShowDiscountModal(false)}>
              Apply
            </Button>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-1.5">
              {(["NONE", "PERCENT", "FIXED"] as const).map((dt) => (
                <button
                  key={dt}
                  type="button"
                  onClick={() => setDiscountType(dt)}
                  className={cn(
                    "rounded-xl border py-2 font-bold cursor-pointer",
                    discountType === dt
                      ? "border-amber-600 bg-amber-50 text-amber-900"
                      : "border-zinc-200"
                  )}
                >
                  {dt === "NONE" ? "None" : dt === "PERCENT" ? "% Off" : `${currency} Off`}
                </button>
              ))}
            </div>
            {discountType !== "NONE" && (
              <>
                <input
                  type="number"
                  min={0}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder={discountType === "PERCENT" ? "e.g. 10" : "e.g. 300"}
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                />
                <input
                  type="text"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Reason (optional)"
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
                />
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Held Orders Modal */}
      {showHeldModal && (
        <Modal
          open
          size="md"
          onClose={() => setShowHeldModal(false)}
          title={`Held Orders (${data.heldOrders.length})`}
        >
          {data.heldOrders.length === 0 ? (
            <p className="text-xs text-zinc-500">No orders currently on hold.</p>
          ) : (
            <div className="space-y-2">
              {data.heldOrders.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{h.reference}</p>
                    <p className="text-[11px] text-zinc-500">
                      #{h.orderNumber} · {h.items.length} items ·{" "}
                      {formatCurrency(h.totalAmount, currency)}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => resumeHeldOrder(h)}>
                      Resume
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void cancelHold(h.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {/* Recent Order History Modal */}
      {showHistoryModal && (
        <Modal
          open
          size="lg"
          onClose={() => setShowHistoryModal(false)}
          title="Recent POS Order History"
        >
          <div className="max-h-96 overflow-y-auto divide-y divide-zinc-100 text-xs">
            {data.recentOrders.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-bold text-zinc-900">
                    #{o.orderNumber} · {o.guestName}
                    {o.tableNumber ? ` (Table ${o.tableNumber})` : ""}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {o.orderType} · {new Date(o.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={o.status === "COMPLETED" ? "success" : "neutral"}>
                    {o.isHeld ? "HELD" : o.status}
                  </Badge>
                  <span className="font-extrabold text-zinc-900">
                    {formatCurrency(o.totalAmount, currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcutsModal && (
        <Modal
          open
          size="sm"
          onClose={() => setShowShortcutsModal(false)}
          title="POS Keyboard Shortcuts"
        >
          <dl className="space-y-1.5 text-xs">
            {[
              ["F2", "Focus product search / barcode"],
              ["F4", "Hold current order"],
              ["F6", "Open held orders"],
              ["F7", "Apply discount"],
              ["F8", "Send order to Kitchen (KDS)"],
              ["F9", "Open Checkout modal"],
              ["Esc", "Close active modal"],
            ].map(([k, desc]) => (
              <div key={k} className="flex justify-between py-1 border-b border-zinc-100">
                <dt className="font-mono font-bold text-amber-700">{k}</dt>
                <dd className="text-zinc-600">{desc}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}

      {/* Printable Thermal Receipt Preview Modal */}
      {receiptPreview && (
        <Modal
          open
          size="sm"
          onClose={() => setReceiptPreview(null)}
          title="Receipt Preview"
          footer={
            <>
              <Button variant="outline" onClick={() => setReceiptPreview(null)}>
                Close
              </Button>
              <Button
                variant="secondary"
                leftIcon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
              >
                Print Receipt
              </Button>
            </>
          }
        >
          <div className="mx-auto max-w-xs rounded-xl border border-dashed border-zinc-300 bg-white p-4 font-mono text-[11px] space-y-2 text-zinc-900">
            <div className="text-center border-b border-dashed border-zinc-300 pb-2">
              <p className="text-sm font-bold">{data.restaurant.name}</p>
              <p className="text-[10px] text-zinc-500">
                #{receiptPreview.orderNumber} · {receiptPreview.orderType}
              </p>
              <p className="text-[10px] text-zinc-500">
                {new Date(receiptPreview.createdAt).toLocaleString()}
              </p>
            </div>
            <div className="space-y-1 border-b border-dashed border-zinc-300 pb-2">
              {receiptPreview.items.map((it) => (
                <div key={it.uid} className="flex justify-between gap-2">
                  <span className="truncate">
                    {it.quantity}x {it.name}
                  </span>
                  <span>
                    {formatCurrency(
                      calculatePosLineTotal({
                        unitPrice: it.unitPrice,
                        quantity: it.quantity,
                        variantDelta: it.variantDelta,
                        modifiersTotal: (it.modifiers ?? []).reduce(
                          (s, m) => s + m.priceDelta,
                          0
                        ),
                      }),
                      currency
                    )}
                  </span>
                </div>
              ))}
            </div>
            <div className="space-y-0.5">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(receiptPreview.totals.subtotal, currency)}</span>
              </div>
              {receiptPreview.totals.totalDiscount > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span>-{formatCurrency(receiptPreview.totals.totalDiscount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Tax</span>
                <span>{formatCurrency(receiptPreview.totals.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-xs font-bold pt-1 border-t border-dashed border-zinc-300">
                <span>TOTAL</span>
                <span>{formatCurrency(receiptPreview.totals.grandTotal, currency)}</span>
              </div>
              {receiptPreview.totals.changeReturned > 0 && (
                <div className="flex justify-between font-bold text-emerald-700">
                  <span>Change</span>
                  <span>{formatCurrency(receiptPreview.totals.changeReturned, currency)}</span>
                </div>
              )}
            </div>
            <p className="text-center text-[10px] text-zinc-500 pt-2">
              {data.restaurant.receiptFooterNote || "Thank you for dining with us!"}
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
