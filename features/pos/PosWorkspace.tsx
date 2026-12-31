"use client";

import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { History, Keyboard, Maximize2, Minimize2, Monitor, PauseCircle, Settings, ShoppingBag, Wifi, WifiOff } from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { RealtimeContext } from "@/components/realtime/RealtimeProvider";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { sumMoney } from "@/lib/finance/money";
import type { SlipData } from "@/lib/pos/receipt";
import { lineTotal, posTotals } from "@/lib/pos/totals";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { PosData, PosHistory } from "@/services/pos/catalog.service";
import { addLine, describeLines, emptyCart, fromDraft, lineKey, restoreCart, toDraft, type Cart, type Customer, type DescribedLine, type Line } from "./cart";
import { CartPanel } from "./CartPanel";
import { Catalog, type Dish } from "./Catalog";
import { CheckoutModal, type Payment } from "./CheckoutModal";
import { CustomerModal, CustomizeModal, DiscountModal, HoldsModal, TablesModal } from "./dialogs";
import { HistoryModal } from "./HistoryModal";
import { RewardsModal } from "./RewardsModal";
import { SettingsModal } from "./SettingsModal";
import { newRequestId } from "@/features/marketing/api";
import { SlipModal } from "./SlipModal";
import { DISPLAY_KEY, useInBrowser, useStored, writeStored } from "./storage";
import { usePosActions } from "./usePosActions";
import { useQuote } from "./useQuote";

type Dialog =
  | { name: "tables" | "customer" | "discount" | "holds" | "history" | "settings" | "shortcuts" | "cart" | "rewards" }
  | { name: "customize"; dish: Dish; line?: Line }
  | { name: "checkout"; settle?: string[]; due?: number }
  | { name: "receipt"; slip: SlipData; duplicate: boolean };

const SHORTCUTS = [
  ["F2", "Search or scan"], ["F3", "Customer"], ["F4", "Hold order"], ["F6", "Held orders"], ["F7", "Discount"],
  ["F8", "Send to kitchen"], ["F9", "Checkout"], ["F10", "Last receipt"], ["Esc", "Close window"],
];

export function PosWorkspace({ initialData }: { initialData: PosData }) {
  // The cart lives in this browser, so it is drawn only there.
  return useInBrowser() ? <Terminal initialData={initialData} /> : <PageSkeleton />;
}

function Terminal({ initialData }: { initialData: PosData }) {
  const { toast } = useToast();
  const [data, setData] = useState(initialData);
  const restaurantId = data.restaurant.id;
  const currency = data.restaurant.currency;
  const [savedCart, setCart] = useStored<Cart>(`pos-cart:${restaurantId}`, emptyCart(initialData.settings.defaultOrderType));
  const cart = restoreCart(savedCart);
  const [favourites, setFavourites] = useStored<string[]>(`pos-favourites:${restaurantId}`, []);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [focused, setFocused] = useState(false);
  const [lastSale, setLastSale] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const connection = useContext(RealtimeContext);
  const [online, setOnline] = useState(() => navigator.onLine);

  const load = useCallback(async () => {
    const res = await fetch("/api/pos", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not refresh");
    setData(await res.json());
  }, []);
  useEffect(() => {
    // Links such as "New delivery order" open the till with the order type already chosen.
    const type = new URLSearchParams(window.location.search).get("type");
    if (type !== "DELIVERY") return;
    window.history.replaceState(null, "", window.location.pathname);
    void Promise.resolve().then(() => setCart((current) => ({ ...current, orderType: type })));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = useLiveData(TOPICS.pos, load);
  const { busy, unconfirmed, send, submit } = usePosActions(restaurantId, () => refresh().catch(() => {}));

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const lines = describeLines(cart.lines, data);
  const offers = useQuote(cart, data, lines.length > 0 && !lines.some((l) => l.problem));
  const { quote } = offers;
  const billed = [...lines, ...(quote?.freeDishes ?? [])];
  const totals = posTotals({
    lines: billed,
    ...(quote ? { benefitDiscount: quote.discount } : {}),
    discount: cart.discount,
    loyaltyPercent: cart.redeemReward ? data.loyalty.percent : 0,
    taxRate: data.restaurant.taxRate,
    serviceRate: cart.orderType !== "DINE_IN" ? 0 : data.restaurant.serviceRate,
    deliveryFee: quote ? quote.deliveryFee :
      cart.orderType === "DELIVERY" && !(data.restaurant.freeDeliveryOver !== null && lines.reduce((sum, l) => sum + lineTotal(l.unitPrice, l.quantity), 0) >= data.restaurant.freeDeliveryOver)
        ? data.restaurant.deliveryFee
        : 0,
  });

  // The customer screen shows only this cart: no names, no other orders, nothing internal.
  const displayed = JSON.stringify({
    restaurant: data.restaurant.name,
    currency,
    taxLabel: data.restaurant.taxLabel,
    items: billed.map((l) => ({ name: "options" in l && l.options ? `${l.name} (${l.options})` : l.name, quantity: l.quantity, total: lineTotal(l.unitPrice, l.quantity) })),
    totals,
  });
  const [paid, setPaid] = useState<{ total: number; change: number } | null>(null);
  useEffect(() => {
    writeStored(DISPLAY_KEY, { ...JSON.parse(displayed), paid: paid && !cart.lines.length ? paid : null });
  }, [displayed, paid, cart.lines.length]);

  const patch = (change: Partial<Cart>) => setCart((current) => ({ ...current, ...change }));
  const close = () => setDialog(null);
  const clear = () => setCart(emptyCart(cart.orderType));
  const add = (line: Line) => {
    setPaid(null);
    setCart((current) => ({ ...current, lines: addLine(current.lines, line) }));
  };
  const addDish = (dish: Dish) => {
    if (!dish.isAvailable) return toast({ variant: "error", title: `${dish.name} is sold out` });
    if (dish.variants.length || dish.modifiers.length) return setDialog({ name: "customize", dish });
    add({ menuItemId: dish.id, modifierIds: [], quantity: 1 });
  };
  const changeQuantity = (key: string, change: number) =>
    setCart((current) => ({
      ...current,
      lines: current.lines.flatMap((l) => {
        if (lineKey(l) !== key) return [l];
        const quantity = Math.min(99, l.quantity + change);
        return quantity > 0 ? [{ ...l, quantity }] : [];
      }),
    }));
  const editLine = (line: DescribedLine) => {
    const dish = data.dishes.find((d) => d.id === line.menuItemId);
    if (dish) setDialog({ name: "customize", dish, line: cart.lines.find((l) => lineKey(l) === line.key) });
  };
  const replaceLine = (previous: Line, next: Line) =>
    setCart((current) => {
      const at = current.lines.findIndex((l) => lineKey(l) === lineKey(previous));
      const rest = current.lines.filter((_, i) => i !== at);
      return { ...current, lines: rest.some((l) => lineKey(l) === lineKey(next)) ? addLine(rest, next) : current.lines.with(at, next) };
    });

  const ready = () => {
    if (!cart.lines.length || lines.some((l) => l.problem)) return false;
    if (offers.waiting || offers.error || quote?.problems.length) {
      toast({ variant: "info", title: offers.waiting ? "Checking offers. Try again in a moment." : "Check the offers on this order first" });
      return false;
    }
    if (cart.orderType === "DINE_IN" && !cart.tableId) {
      setDialog({ name: "tables" });
      toast({ variant: "info", title: "Select a table first" });
      return false;
    }
    if (cart.orderType === "DELIVERY" && !(cart.deliveryPhone && cart.deliveryAddress)) {
      toast({ variant: "info", title: "Add the delivery phone and address" });
      return false;
    }
    if (cart.orderType === "DELIVERY" && (quote?.deliveryProblem || (cart.deliveryFeeChange && cart.deliveryFeeChange.reason.trim().length < 3))) {
      toast({ variant: "info", title: quote?.deliveryProblem || "Say why the delivery fee is different" });
      return false;
    }
    return true;
  };

  const showReceipt = async (orderIds: string[], duplicate: boolean) => {
    const res = await fetch(`/api/pos?view=receipt&orderIds=${orderIds.join(",")}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return toast({ variant: "error", title: "Could not load the receipt" });
    const slip: SlipData = await res.json();
    if (!duplicate) setPaid({ total: slip.total, change: slip.change ?? 0 });
    setDialog({ name: "receipt", slip, duplicate });
  };

  /** The discount on screen goes along, so a price that changed meanwhile is refused instead of charged. */
  const sale = () => ({ ...toDraft(cart), ...(data.loyalty.offers ? { expectedDiscount: quote?.discount ?? 0 } : {}) });

  const sendToKitchen = async () => {
    if (!data.permissions.create || !ready()) return;
    const outcome = await submit({ draft: sale(), holdId: cart.holdId }, "Sent to the kitchen");
    if (outcome.ok) {
      clear();
      close();
    }
  };

  const checkout = () => {
    if (!data.permissions.pay) return;
    if (ready()) setDialog({ name: "checkout" });
  };

  const pay = async ({ email, handOver, ...payment }: Payment) => {
    if (dialog?.name !== "checkout") return;
    const settling = dialog.settle;
    const outcome = await submit(
      settling
        ? { orderIds: settling, ...payment }
        : { draft: { ...sale(), guestEmail: email }, holdId: cart.holdId, handOver, ...payment },
      "Payment recorded",
    );
    if (!outcome.ok) return;
    // Closed before the cart empties, so a blank checkout never shows.
    close();
    if (!settling) clear();
    setLastSale(outcome.reply.orderIds);
    await showReceipt(outcome.reply.orderIds, false);
  };

  const hold = async () => {
    if (!data.permissions.create || !cart.lines.length) return;
    const table = data.tables.find((t) => t.id === cart.tableId);
    const outcome = await send(
      { action: "hold", holdId: cart.holdId, reference: cart.guestName || (table ? `Table ${table.number}` : ""), total: totals.total, draft: toDraft(cart) },
      "Order held",
    );
    if (outcome.ok) clear();
  };

  const resume = async (held: PosData["holds"][number]) => {
    if (cart.lines.length && cart.holdId !== held.id) return toast({ variant: "info", title: "Hold or clear the current cart first" });
    let customer: Customer | null = null;
    if (held.draft.customerId) {
      const res = await fetch(`/api/pos?view=customers&q=${encodeURIComponent(held.draft.guestName)}`, { cache: "no-store" }).catch(() => null);
      customer = res?.ok ? ((await res.json()) as Customer[]).find((c) => c.id === held.draft.customerId) ?? null : null;
    }
    setCart(fromDraft(held.draft, held.id, customer));
    close();
  };

  const reorder = (order: PosHistory["orders"][number]) => {
    let added = 0;
    for (const item of order.items) {
      const dish = data.dishes.find((d) => d.name === item.name && d.isAvailable);
      if (dish && !dish.variants.length && !dish.modifiers.length) {
        add({ menuItemId: dish.id, modifierIds: [], quantity: item.quantity });
        added += 1;
      }
    }
    toast({ variant: added ? "success" : "info", title: `${added} of ${order.items.length} items added`, description: added < order.items.length ? "Add dishes with options, combos or removed items by hand." : undefined });
    close();
  };

  const toggleFocus = () => {
    setFocused(!focused);
    if (!focused) void document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const actions: Record<string, () => unknown> = {
        F2: () => searchRef.current?.focus(),
        F3: () => setDialog({ name: "customer" }),
        F4: hold,
        F6: () => setDialog({ name: "holds" }),
        F7: () => data.permissions.discount && cart.lines.length && setDialog({ name: "discount" }),
        F8: sendToKitchen,
        F9: checkout,
        F10: () => lastSale.length && showReceipt(lastSale, true),
      };
      const run = actions[event.key];
      if (!run) return;
      event.preventDefault();
      // Holding a key, or pressing one over an open window, must not move money or food.
      if (!event.repeat && !dialog) void run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const inCart = new Map<string, number>();
  for (const line of cart.lines) if (line.menuItemId) inCart.set(line.menuItemId, (inCart.get(line.menuItemId) ?? 0) + line.quantity);
  const connected = online && connection?.getStatus() !== "disconnected";
  const due = dialog?.name === "checkout" ? dialog.due ?? totals.total : totals.total;

  const panel = (className: string) => (
    <CartPanel
      data={data} cart={cart} lines={lines} totals={totals} offers={offers} busy={busy} className={className}
      onChange={patch} onQuantity={changeQuantity} onEdit={editLine} onOpen={(name) => setDialog({ name })}
      onHold={() => void hold()} onSend={() => void sendToKitchen()} onCheckout={checkout} onClear={clear}
    />
  );

  return (
    <div data-pos-terminal className={cn("flex min-h-0 flex-col gap-3", focused ? "fixed inset-0 z-40 bg-[#f8f7f4] p-3" : "h-[calc(100dvh-9rem)] min-h-[32rem]")}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <h1 className="text-base font-bold text-zinc-900">Point of Sale</h1>
          <span className={cn("inline-flex items-center gap-1 font-semibold", connected ? "text-emerald-600" : "text-rose-600")}>
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{connected ? "Online" : "Offline"}</span>
          </span>
          <span className="hidden text-zinc-500 md:inline">
            {data.user.name} · {data.drawerCashier ? `Drawer: ${data.drawerCashier}` : "Drawer closed"}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setDialog({ name: "holds" })} leftIcon={<PauseCircle className="h-3.5 w-3.5" />}>Held ({data.holds.length})</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ name: "history" })} leftIcon={<History className="h-3.5 w-3.5" />}>Orders</Button>
          <Button size="sm" variant="outline" aria-label="Customer screen" title="Customer screen" onClick={() => window.open("/pos/display", "tableos-customer", "width=900,height=700")}><Monitor className="h-3.5 w-3.5" /></Button>
          {data.permissions.settings && <Button size="sm" variant="outline" aria-label="POS settings" title="POS settings" onClick={() => setDialog({ name: "settings" })}><Settings className="h-3.5 w-3.5" /></Button>}
          <Button size="sm" variant="outline" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" className="hidden sm:inline-flex" onClick={() => setDialog({ name: "shortcuts" })}><Keyboard className="h-3.5 w-3.5" /></Button>
          <Button size="sm" variant="outline" aria-label={focused ? "Exit full screen" : "Full screen"} title="Full screen" onClick={toggleFocus}>
            {focused ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
          <RefreshButton onRefresh={refresh} label="" />
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <Catalog
          data={data} inCart={inCart} favourites={favourites} searchRef={searchRef} onDish={addDish}
          onCombo={(id) => add({ comboDealId: id, modifierIds: [], quantity: 1 })}
          onFavourite={(id) => setFavourites((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))}
        />
        {panel("hidden lg:flex")}
      </div>
      <Button size="lg" variant="secondary" className="sticky bottom-2 z-20 w-full shrink-0 shadow-lg lg:hidden" onClick={() => setDialog({ name: "cart" })} leftIcon={<ShoppingBag className="h-4 w-4" />}>
        View order · {totals.itemCount} {totals.itemCount === 1 ? "item" : "items"} · {formatCurrency(totals.total, currency)}
      </Button>

      {dialog?.name === "cart" && <Modal open onClose={close} title="Current order">{panel("h-[68dvh]")}</Modal>}
      {dialog?.name === "customize" && (
        <CustomizeModal dish={dialog.dish} initial={dialog.line} currency={currency} onClose={close}
          onSave={(line) => { if (dialog.line) replaceLine(dialog.line, line); else add(line); close(); }} />
      )}
      {dialog?.name === "tables" && (
        <TablesModal data={data} selected={cart.tableId} busy={busy} onClose={close}
          onSelect={(tableId) => { patch({ tableId, orderType: "DINE_IN" }); close(); }}
          onSettle={(table) => setDialog({ name: "checkout", settle: table.orders.filter((o) => o.balance > 0).map((o) => o.id), due: sumMoney(table.orders.map((o) => o.balance)) })}
          onApprove={(orderId) => void send({ action: "approve_order", orderId }, "Order approved")}
          onCancel={(orderId) => window.confirm("Cancel this order? The kitchen stops it and its stock is released.") && void send({ action: "cancel_order", orderId }, "Order cancelled")} />
      )}
      {dialog?.name === "customer" && (
        <CustomerModal data={data} cart={cart} onClose={close} onChange={patch}
          onCreate={async (input) => {
            const outcome = await send<Customer>({ action: "create_customer", ...input }, "Customer added");
            return outcome.ok ? outcome.reply : null;
          }} />
      )}
      {dialog?.name === "rewards" && (
        <RewardsModal data={data} cart={cart} busy={busy} onClose={close} onChange={patch} onCustomer={() => setDialog({ name: "customer" })}
          onClaim={async (rewardId) => {
            const outcome = await send<{ id: string }>({ action: "claim_reward", customerId: cart.customer?.id, rewardId, requestId: newRequestId(), identityChecked: cart.identityChecked }, "Reward ready to use");
            return outcome.ok ? outcome.reply.id : null;
          }} />
      )}
      {dialog?.name === "discount" && (
        <DiscountModal currency={currency} discount={cart.discount} maxPercent={data.settings.maxDiscountPercent} onClose={close} onApply={(discount) => patch({ discount })} />
      )}
      {dialog?.name === "checkout" && (
        <CheckoutModal key={due} currency={currency} due={due} email={dialog.settle ? "" : cart.guestEmail}
          canHandOver={!dialog.settle && cart.orderType === "TAKEAWAY"} busy={busy} unconfirmed={unconfirmed} onClose={close} onPay={(payment) => void pay(payment)} />
      )}
      {dialog?.name === "holds" && (
        <HoldsModal data={data} onClose={close} onResume={(held) => void resume(held)}
          onDiscard={(holdId) => window.confirm("Remove this held order?") && void send({ action: "discard_hold", holdId }, "Held order removed").then((o) => o.ok && cart.holdId === holdId && patch({ holdId: null }))} />
      )}
      {dialog?.name === "history" && (
        <HistoryModal data={data} busy={busy} onClose={close} onReorder={reorder}
          onReceipt={(orderId) => void showReceipt([orderId], true)}
          onRefund={(paymentId, reason) => send({ action: "refund", paymentId, reason }, "Payment refunded")}
          onCancel={async (orderId) => window.confirm("Cancel this order?") && send({ action: "cancel_order", orderId }, "Order cancelled")} />
      )}
      {dialog?.name === "settings" && (
        <SettingsModal data={data} busy={busy} onClose={close}
          onSave={(settings) => void send({ action: "save_settings", settings }, "Settings saved").then((o) => o.ok && close())} />
      )}
      {dialog?.name === "receipt" && (
        <SlipModal slip={dialog.slip} width={data.settings.receiptWidth} duplicate={dialog.duplicate} onClose={close}
          onBlocked={() => toast({ variant: "error", title: "Allow pop-ups to print" })} />
      )}
      {dialog?.name === "shortcuts" && (
        <Modal open size="sm" onClose={close} title="Keyboard shortcuts">
          <dl className="space-y-1 text-xs">
            {SHORTCUTS.map(([key, action]) => (
              <div key={key} className="flex justify-between border-b border-zinc-100 py-1">
                <dt className="font-mono font-bold text-amber-700">{key}</dt>
                <dd className="text-zinc-600">{action}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </div>
  );
}
