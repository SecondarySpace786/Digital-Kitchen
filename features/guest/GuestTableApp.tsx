"use client";

import { sizedImage } from "@/lib/image-url";
import { loadJson } from "@/lib/realtime/load";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Clock, HelpCircle, Loader2, Utensils, Wifi } from "lucide-react";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { exitMotion } from "@/components/motion/exitMotion";
import { flyToCart } from "@/components/motion/flyToCart";
import { useLiveData } from "@/components/realtime/hooks";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { useToast } from "@/components/ui/ToastProvider";
import { GUEST_TABLE_APP_GUIDE } from "@/config/system-guides";
import { describeEntry, makeEntry, type CartEntry } from "@/lib/cx/cart";
import { CX_LANGUAGES, type CxLanguage, type TextKey } from "@/lib/cx/i18n";
import { DEFAULT_CX_SETTINGS } from "@/lib/cx/settings";
import { NO_FILTER, type MenuFilter } from "@/lib/cx/menu-filter";
import type { RequestKind } from "@/lib/cx/service-requests";
import { HappyHourNote } from "@/features/rewards/RewardsView";
import { useOfferChoice } from "@/features/rewards/useOffers";
import { useRewards } from "@/features/rewards/useRewards";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { TOPICS } from "@/lib/realtime/topics";
import { formatRestaurantTimings } from "@/lib/restaurant-hours";
import { playNotificationChime } from "@/lib/sound";
import { cn } from "@/lib/utils";
import { GuestAiMenuChat } from "./GuestAiMenuChat";
import { GuestProvider, useGuest, type GuestData, type GuestDish, type GuestOrder } from "./guest-context";
import { DishSheet, type Sharing } from "./menu/DishSheet";
import { CategoryBar, MenuTab } from "./menu/MenuTab";
import { BillSheet } from "./orders/BillSheet";
import { CartSheet, GroupCartSheet } from "./orders/CartSheet";
import { GroupCard } from "./orders/GroupCard";
import { OrdersTab } from "./orders/OrdersTab";
import { FeedbackPanel } from "./service/FeedbackPanel";
import { GamesPanel } from "./service/GamesPanel";
import { RewardsPanel, type Loyalty } from "./service/RewardsPanel";
import { ServiceTab } from "./service/ServiceTab";
import { Sheet } from "./Sheet";
import { useCart } from "./useCart";
import { useGroup } from "./useGroup";
import { useStored } from "./useStored";
import { VisitGate } from "./VisitGate";

type Tab = "menu" | "orders" | "rewards" | "games" | "feedback" | "service";
const TABS: [Tab, TextKey][] = [["menu", "tabMenu"], ["orders", "tabOrders"], ["rewards", "tabRewards"], ["games", "tabGames"], ["feedback", "tabFeedback"], ["service", "tabService"]];
const NONE: string[] = [];
const HEADER_BUTTON = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer";

export function GuestTableApp({ initialData, slug, token }: { initialData: GuestData; slug: string; token: string }) {
  const [data, setData] = useState(initialData);
  const load = useCallback(async () => {
    setData(await loadJson<GuestData>(`/api/public/r/${slug}/t/${token}`));
  }, [slug, token]);
  const reload = useLiveData(TOPICS.guestTable, load);
  // A failed refresh keeps the last good screen.
  const refresh = useCallback(() => reload().catch(() => {}), [reload]);
  return (
    <GuestProvider data={data} slug={slug} token={token} refresh={refresh}>
      <GuestShell />
    </GuestProvider>
  );
}

/** Tells the guest when one of their orders moves on. */
function useOrderNews() {
  const { data, t } = useGuest();
  const { toast } = useToast();
  const seen = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const mine = [...data.activeOrders.filter((o) => o.mine), ...data.pastOrders];
    for (const order of mine) {
      const before = seen.current?.get(order.id);
      if (!before || before === order.status || !data.cx.customerNotificationsEnabled) continue;
      const ready = order.status === "READY";
      playNotificationChime(ready ? "ready" : "alert");
      toast({
        variant: ready ? "success" : order.status === "CANCELLED" ? "warning" : "info",
        title: ready ? t("readyUpdate", { n: order.orderNumber }) : t("statusUpdate", { n: order.orderNumber, status: t(`st_${order.status}` as TextKey) }),
      });
    }
    seen.current = new Map(mine.map((o) => [o.id, o.status]));
  }, [data, t, toast]);
}

/** The simple points balance, for restaurants without the rewards tables. */
function useLoyalty(on: boolean) {
  const { api, data } = useGuest();
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const contact = on && data.identity?.linked ? data.identity.contact : null;
  const load = useCallback(async () => setLoyalty(contact ? await api<Loyalty>("/loyalty").catch(() => null) : null), [api, contact]);
  useLiveData(TOPICS.loyalty, load);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  return loyalty;
}

function Header({ tab, setTab, onGuide, onWifi, onWaiter, calling, children }: {
  tab: Tab; setTab: (tab: Tab) => void; onGuide: () => void; onWifi: () => void; onWaiter: () => void; calling: boolean; children?: React.ReactNode;
}) {
  const { data, t, lang, setLang } = useGuest();
  const { restaurant, table, cx } = data;
  const hours = formatRestaurantTimings(restaurant);
  const languages = CX_LANGUAGES.filter((l) => cx.supportedLanguages.includes(l.code));
  const tabs = TABS.filter(([key]) => (key !== "games" || cx.gamesEnabled) && (key !== "feedback" || cx.feedbackEnabled));
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {restaurant.logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={sizedImage(restaurant.logoUrl, 160)} alt="" className="h-8 w-8 shrink-0 rounded-xl object-cover" />
              : <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400"><Utensils className="h-4 w-4" /></div>}
            <h1 className="truncate text-base font-bold text-zinc-900">{restaurant.name}</h1>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
            <span className="font-semibold text-zinc-800">{t("table", { n: table.tableNumber })}</span>
            {table.label && <span>· {table.label}</span>}
            {hours && <span className="hidden items-center gap-1 text-[11px] md:inline-flex"><Clock className="h-3 w-3 text-amber-600" /><span dir="ltr">{hours}</span></span>}
            {restaurant.isOpenNow !== null && (
              <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", restaurant.isOpenNow ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700")}>{restaurant.isOpenNow ? t("open") : t("closed")}</span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {languages.length > 1 && (
            <select value={lang} onChange={(event) => setLang(event.target.value as CxLanguage)} aria-label={t("language")} className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-1.5 text-xs font-medium text-zinc-700 cursor-pointer">
              {languages.map((l) => <option key={l.code} value={l.code}>{l.short}</option>)}
            </select>
          )}
          <button type="button" onClick={onGuide} aria-label={t("guide")} className={cn(HEADER_BUTTON, "max-[389px]:hidden")}><HelpCircle className="h-3.5 w-3.5 text-amber-600" /><span className="hidden sm:inline">{t("guide")}</span></button>
          {restaurant.wifiSsid && <button type="button" onClick={onWifi} aria-label={t("wifi")} className={cn(HEADER_BUTTON, "max-[359px]:hidden")}><Wifi className="h-3.5 w-3.5 text-amber-600" /><span className="hidden sm:inline">{t("wifi")}</span></button>}
          {cx.waiterRequestsEnabled && cx.requestKinds.includes("WAITER") && (
            <button type="button" onClick={onWaiter} disabled={calling} className="inline-flex h-9 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-amber-600 px-2.5 text-[11px] font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-60 sm:gap-1.5 sm:px-3 sm:text-xs cursor-pointer">
              {calling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
              <span className="sm:hidden">{t("waiter")}</span><span className="hidden sm:inline">{t("callWaiter")}</span>
            </button>
          )}
        </div>
      </div>
      <nav className="mx-auto flex max-w-3xl border-t border-zinc-100 px-1">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)} className={cn("min-w-0 flex-1 truncate border-b-2 px-0.5 py-2.5 text-[11px] font-semibold max-[359px]:px-0 max-[359px]:text-[9.5px] max-[359px]:tracking-tight transition-colors sm:text-xs cursor-pointer", tab === key ? "border-amber-600 text-amber-700" : "border-transparent text-zinc-500 hover:text-zinc-800")}>
            {t(label)}{key === "orders" && data.activeOrders.length > 0 && ` (${data.activeOrders.length})`}
          </button>
        ))}
      </nav>
      {children}
    </header>
  );
}

function WifiSheet({ onClose }: { onClose: () => void }) {
  const { t, data } = useGuest();
  const { wifiSsid, wifiPassword } = data.restaurant;
  return (
    <Sheet title={t("wifi")} onClose={onClose}>
      <dl className="space-y-2 rounded-2xl bg-zinc-50 p-3.5 text-xs text-zinc-500">
        <dt>{t("wifiName")}</dt><dd dir="ltr" className="break-all text-start font-mono text-sm font-bold text-zinc-900">{wifiSsid}</dd>
        {wifiPassword && <><dt>{t("password")}</dt><dd dir="ltr" className="break-all text-start font-mono text-sm font-bold text-zinc-900">{wifiPassword}</dd></>}
      </dl>
    </Sheet>
  );
}

function GuestShell() {
  const { data, slug, t, dir, lang, money, api, attempt, refresh } = useGuest();
  const { toast } = useToast();
  const cart = useCart();
  const groupState = useGroup();
  const rewards = useRewards(slug, data.identity?.contact ?? "", { t, lang });
  const offers = useOfferChoice(rewards);
  const loyalty = useLoyalty(rewards.off);
  useOrderNews();
  const [tab, setTab] = useState<Tab>("menu");
  const [filter, setFilterState] = useState<MenuFilter>(NO_FILTER);
  const [viewed, setViewed] = useStored<string[]>(`tableos_viewed_${slug}`, NONE);
  const [savedName, setName] = useStored<string>(`tableos_name_${slug}`, "");
  const [dish, setDish] = useState<{ dish: GuestDish; editing?: CartEntry } | null>(null);
  const [panel, setPanel] = useState<"" | "cart" | "bill" | "wifi" | "guide">("");
  const [asking, setAsking] = useState<string | null>(null);
  const { inGroup, group } = groupState;
  const name = savedName || data.identity?.name || "";

  const setFilter = (change: Partial<MenuFilter>) => setFilterState((current) => ({ ...current, ...change }));
  const go = (next: Tab) => {
    setTab(next);
    window.scrollTo({ top: 0 });
  };

  const add = async (entry: CartEntry, label: string, sharing?: Sharing) => {
    if (inGroup) {
      const added = await attempt(() => groupState.addToGroup(entry, sharing?.isShared, sharing?.sharedWith));
      if (!added) return false;
    } else cart.add(entry);
    toast({ variant: "success", title: t("added", { name: label }) });
    return true;
  };
  const openDish = (next: GuestDish, editing?: CartEntry) => {
    setPanel("");
    setDish({ dish: next, editing });
    setViewed((current) => [next.id, ...current.filter((id) => id !== next.id)].slice(0, 12));
  };
  const addPlain = (next: GuestDish) => void add(makeEntry({ menuItemId: next.id, quantity: 1, modifierIds: [], notes: "" }), next.name);

  /** Only dishes and options that can be ordered today go back into the cart, at today's price. */
  const reorder = async (order: GuestOrder) => {
    const missing: string[] = [];
    const entries = order.items.flatMap((item) => {
      const found = data.items.find((d) => d.name === item.nameSnapshot);
      const combo = found ? null : data.combos.find((c) => c.name === item.nameSnapshot);
      const variant = item.selectedVariant as { id?: string } | null;
      const modifiers = Array.isArray(item.selectedModifiers) ? (item.selectedModifiers as { id?: string }[]) : [];
      const entry = makeEntry({ menuItemId: found?.id, comboDealId: combo?.id, quantity: item.quantity, variantId: variant?.id, modifierIds: modifiers.flatMap((m) => m.id ?? []), notes: item.notes ?? "" });
      const line = found || combo ? describeEntry(entry, data) : null;
      if (line?.available) return [entry];
      missing.push(item.nameSnapshot);
      return [];
    });
    if (inGroup) for (const entry of entries) await attempt(() => groupState.addToGroup(entry));
    else entries.forEach(cart.add);
    toast(missing.length ? { variant: "warning", title: t("someUnavailable", { names: missing.join(", ") }) } : { variant: "info", title: t("orderAgainNote") });
    if (entries.length) setPanel("cart");
  };

  const ask = async (kind: RequestKind, message = "") => {
    setAsking(kind);
    const sent = await attempt(() => api<{ request: { repeated?: boolean } }>("/service-requests", "POST", { kind, message }));
    if (sent) {
      toast({ variant: "success", title: sent.request.repeated ? t("alreadyAsked") : t("staffNotified") });
      await refresh();
    }
    setAsking(null);
    return !!sent;
  };

  const ordered = async () => {
    setPanel("");
    go("orders");
    await refresh();
  };

  const groupCount = inGroup ? group!.cart.reduce((sum, line) => sum + line.quantity, 0) : 0;
  const count = inGroup ? groupCount : cart.count;
  const subtotal = inGroup ? sumMoney(group!.cart.map((line) => lineTotal(line.unitPrice, line.quantity))) : cart.subtotal;
  const canOrder = data.cx.guestOrderingEnabled && ["MEMBER", "OPEN"].includes(data.access) && !(data.access === "OPEN" && data.table.status === "RESERVED");
  const lastOrder = data.pastOrders[0] ?? data.activeOrders.find((o) => o.mine);
  const groupCard = (
    <GroupCard
      state={groupState}
      name={name}
      onJoined={async (joined) => {
        setName(joined);
        // What was already chosen on this phone comes along into the shared cart.
        for (const entry of cart.entries) await groupState.addToGroup(entry);
        cart.clear();
        toast({ variant: "success", title: t("joinedGroup") });
        await refresh();
      }}
    />
  );

  return (
    <div onClickCapture={flyToCart} dir={dir} lang={lang === "ur" ? "ur" : lang === "roman" ? "ur-Latn" : "en"} className="min-h-screen bg-[#f8f7f4] pb-28 text-zinc-900">
      <Header tab={tab} setTab={go} onGuide={() => setPanel("guide")} onWifi={() => setPanel("wifi")} onWaiter={() => void ask("WAITER")} calling={asking === "WAITER"}>
        {tab === "menu" && <CategoryBar filter={filter} setFilter={setFilter} />}
      </Header>

      <main className="mx-auto max-w-3xl px-4 py-4">
        {tab === "menu" && (
          <MenuTab
            filter={filter}
            setFilter={setFilter}
            cartDishIds={inGroup ? group!.cart.flatMap((line) => line.menuItemId ?? []) : cart.entries.flatMap((entry) => entry.menuItemId ?? [])}
            viewedIds={viewed}
            onOpen={openDish}
            onAdd={(entry, label) => void add(entry, label)}
            onReorder={data.cx.reorderEnabled && data.cx.guestOrderingEnabled && lastOrder ? () => void reorder(lastOrder) : undefined}
            above={
              <>
                {data.restaurant.coverImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sizedImage(data.restaurant.coverImageUrl, 1200)} alt="" className="h-32 w-full rounded-2xl object-cover sm:h-44" />
                )}
                <p className="text-sm text-zinc-600">{data.cx.welcomeMessage === DEFAULT_CX_SETTINGS.welcomeMessage ? t("welcome") : data.cx.welcomeMessage} {t("orderAsGuest")}</p>
                <HappyHourNote data={rewards.data} words={{ t, lang, money }} channel="DINE_IN" />
                <VisitGate />
                {!data.cx.guestOrderingEnabled && <p className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">{t("orderingOff")}</p>}
                {data.cx.guestOrderingEnabled && groupCard}
              </>
            }
          />
        )}
        {tab === "orders" && <OrdersTab onPay={() => setPanel("bill")} onBrowse={() => go("menu")} onReorder={(order) => void reorder(order)} above={<VisitGate />} />}
        {tab === "rewards" && <RewardsPanel rewards={rewards} offers={offers} loyalty={loyalty} onUse={() => { go("menu"); setPanel("cart"); }} />}
        {/* Stays in place while hidden, so a game carries on where it stopped. */}
        <div hidden={tab !== "games"}><GamesPanel /></div>
        {tab === "feedback" && <FeedbackPanel name={name} />}
        {tab === "service" && <ServiceTab name={name} ask={ask} asking={asking} />}
      </main>

      {tab === "menu" && data.restaurant.aiMenuEnabled && <GuestAiMenuChat raised={count > 0} onAdd={addPlain} onOpen={openDish} />}

      {count > 0 && canOrder && (
        <div ref={exitMotion} className="motion-slide-up fixed inset-x-0 bottom-4 z-40 mx-auto max-w-3xl px-4">
          <button data-cart-target type="button" onClick={() => setPanel("cart")} className="flex w-full items-center justify-between rounded-2xl bg-zinc-900 px-5 py-3.5 text-white shadow-xl transition-colors hover:bg-zinc-800 cursor-pointer">
            <span className="flex items-center gap-2.5">
              <span key={count} className="motion-pop flex h-6 min-w-6 items-center justify-center rounded-lg bg-amber-500 px-1 text-xs font-bold text-zinc-950">{count}</span>
              <span className="text-sm font-semibold">{inGroup ? t("groupCart") : t("viewCart")}</span>
            </span>
            <span className="text-sm font-bold text-amber-400"><AnimatedCounter value={money(subtotal)} /></span>
          </button>
        </div>
      )}

      {dish && (
        <DishSheet
          key={dish.dish.id + (dish.editing?.key ?? "")}
          dish={data.items.find((d) => d.id === dish.dish.id) ?? dish.dish}
          editing={dish.editing}
          group={inGroup ? group : null}
          onClose={() => setDish(null)}
          onSave={async (entry, sharing) => {
            if (!dish.editing) return add(entry, dish.dish.name, sharing);
            cart.replace(dish.editing.key, entry);
            setPanel("cart");
            return true;
          }}
        />
      )}
      {panel === "cart" && (inGroup
        ? <GroupCartSheet state={groupState} rewards={rewards} offers={offers} onClose={() => setPanel("")} onOrdered={ordered} />
        : <CartSheet cart={cart} loyalty={loyalty} rewards={rewards} offers={offers} name={name} setName={setName} onClose={() => setPanel("")} onOrdered={ordered} onOpen={openDish} onAdd={addPlain} onEdit={(entry) => { const found = data.items.find((d) => d.id === entry.menuItemId); if (found) openDish(found, entry); }} />)}
      {panel === "bill" && <BillSheet onClose={() => setPanel("")} onPaid={refresh} />}
      {panel === "wifi" && <WifiSheet onClose={() => setPanel("")} />}
      <BilingualGuideModal open={panel === "guide"} onClose={() => setPanel("")} guide={GUEST_TABLE_APP_GUIDE} images={data.restaurant.guestGuideImages} />
    </div>
  );
}
