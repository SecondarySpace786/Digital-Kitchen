import { sizedImage } from "@/lib/image-url";
import React from "react";
import { AlertTriangle, Clock, Flame, Heart, Plus } from "lucide-react";
import { detectAllergenConflicts } from "@/lib/cx/allergens";
import type { TextKey } from "@/lib/cx/i18n";
import { priceFrom } from "@/lib/cx/menu-filter";
import { cn } from "@/lib/utils";
import { useGuest, type GuestDish } from "../guest-context";

export const needsOptions = (dish: GuestDish) => dish.variants.length > 0 || dish.modifiers.some((m) => m.isRequired);

export function DishPhoto({ url, name, className }: { url: string | null; name: string; className?: string }) {
  const { t } = useGuest();
  if (!url) return null;
  // Photos come from whatever host the restaurant uses.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={sizedImage(url, 640)} alt={t("photo", { name })} loading="lazy" decoding="async" className={cn("bg-zinc-100 object-cover", className)} />;
}

const BADGE = "rounded-full px-2 py-0.5 text-[10px] font-semibold";

export function DishBadges({ dish }: { dish: GuestDish }) {
  const { t } = useGuest();
  return (
    <>
      {dish.isFeatured && <span className={cn(BADGE, "bg-amber-100 text-amber-800")}>{t("chefsPick")}</span>}
      {dish.isVegetarian && <span className={cn(BADGE, "bg-emerald-100 text-emerald-800")}>{t("veg")}</span>}
      {dish.isVegan && <span className={cn(BADGE, "bg-teal-100 text-teal-800")}>{t("vegan")}</span>}
      {dish.isGlutenFree && <span className={cn(BADGE, "bg-sky-100 text-sky-800")}>{t("glutenFree")}</span>}
    </>
  );
}

export function DishFacts({ dish }: { dish: GuestDish }) {
  const { t } = useGuest();
  return (
    <>
      {dish.prepTimeMinutes > 0 && (
        <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{t("minutes", { n: dish.prepTimeMinutes })}</span>
      )}
      {dish.spiceLevel !== "NONE" && (
        <span className="inline-flex items-center gap-1 font-medium text-rose-600"><Flame className="h-3 w-3" />{t(`spice_${dish.spiceLevel}` as TextKey)}</span>
      )}
      {dish.todayOrdersCount > 0 && <span className="font-semibold text-rose-700">{t("orderedToday", { n: dish.todayOrdersCount })}</span>}
    </>
  );
}

export function AllergyWarning({ dish, className }: { dish: GuestDish; className?: string }) {
  const { t, diet } = useGuest();
  const clash = detectAllergenConflicts(dish.allergens, diet.allergens);
  if (!clash.length) return null;
  return (
    <p className={cn("flex items-start gap-1.5 text-[11px] font-semibold text-rose-700", className)}>
      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />{t("containsYours", { names: clash.join(", ") })}
    </p>
  );
}

export function FavouriteButton({ dish, className }: { dish: GuestDish; className?: string }) {
  const { t, data, favourites, toggleFavourite } = useGuest();
  if (!data.cx.favouritesEnabled) return null;
  const on = favourites.includes(dish.id);
  return (
    <button type="button" aria-pressed={on} aria-label={`${t("favourite")}: ${dish.name}`} onClick={() => toggleFavourite(dish.id)} className={cn("rounded-full p-2 text-zinc-400 hover:bg-zinc-100 cursor-pointer", className)}>
      <Heart key={String(on)} className={cn("motion-pop h-4 w-4", on && "fill-rose-500 text-rose-500")} />
    </button>
  );
}

export function DishCard({ dish, onOpen, onAdd }: { dish: GuestDish; onOpen: () => void; onAdd: () => void }) {
  const { t, money, data } = useGuest();
  const withOptions = needsOptions(dish);
  return (
    <article className={cn("relative rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs transition-all hover:border-amber-300", !dish.isAvailable && "opacity-70")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-zinc-900">
            {/* The whole card opens the dish; the buttons sit above this layer. */}
            <button type="button" onClick={onOpen} className="break-words text-start after:absolute after:inset-0 after:rounded-2xl cursor-pointer">{dish.name}</button>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5"><DishBadges dish={dish} /></div>
          {dish.description && <p className="mt-1 line-clamp-2 text-xs text-zinc-600">{dish.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500">
            <DishFacts dish={dish} />
            {dish.allergens.length > 0 && <span className="text-amber-700">{t("contains")}: {dish.allergens.join(", ")}</span>}
          </div>
          <AllergyWarning dish={dish} className="mt-1.5" />
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <DishPhoto url={dish.imageUrl} name={dish.name} className="h-20 w-20 rounded-xl" />
          <span className="text-sm font-bold text-zinc-900">{dish.variants.length > 1 ? t("from", { amount: money(priceFrom(dish)) }) : money(priceFrom(dish))}</span>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <FavouriteButton dish={dish} className="relative z-10 -ms-2" />
        {!dish.isAvailable ? (
          <span className="rounded-xl bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-600">{t("soldOut")}</span>
        ) : data.cx.guestOrderingEnabled && (
          <button
            type="button"
            {...(withOptions ? {} : { "data-add-to-cart": true })}
            aria-label={`${withOptions ? t("chooseOptions") : t("add")}: ${dish.name}`}
            onClick={withOptions ? onOpen : onAdd}
            className="motion-button relative z-10 inline-flex min-h-9 items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />{withOptions ? t("chooseOptions") : t("add")}
          </button>
        )}
      </div>
    </article>
  );
}

/** Small cards that scroll sideways, for suggestions and recently viewed dishes. */
export function DishStrip({ title, icon, dishes, note, onOpen, onAdd }: {
  title: string; icon?: React.ReactNode; dishes: GuestDish[]; note?: (dish: GuestDish) => string | null; onOpen: (dish: GuestDish) => void; onAdd: (dish: GuestDish) => void;
}) {
  const { t, money, data } = useGuest();
  if (!dishes.length) return null;
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-zinc-900">{icon}{title}</h2>
      <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
        {dishes.map((dish) => (
          <div key={dish.id} className="flex w-40 shrink-0 flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs">
            <button type="button" onClick={() => onOpen(dish)} className="text-start cursor-pointer">
              <DishPhoto url={dish.imageUrl} name={dish.name} className="mb-2 h-20 w-full rounded-xl" />
              <span className="line-clamp-2 text-xs font-bold text-zinc-900">{dish.name}</span>
              {note?.(dish) && <span className="block text-[11px] font-medium text-rose-600">{note(dish)}</span>}
            </button>
            <div className="mt-2 flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-zinc-700">{money(priceFrom(dish))}</span>
              {data.cx.guestOrderingEnabled && dish.isAvailable && (
                <button
                  type="button"
                  {...(needsOptions(dish) ? {} : { "data-add-to-cart": true })}
                  aria-label={`${t("add")}: ${dish.name}`}
                  onClick={() => (needsOptions(dish) ? onOpen(dish) : onAdd(dish))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
