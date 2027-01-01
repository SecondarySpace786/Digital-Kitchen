import { sizedImage } from "@/lib/image-url";
import React from "react";
import { Flame, Plus, UtensilsCrossed } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn, formatCurrency } from "@/lib/utils";

export interface FoodCardProps {
  name: string;
  description?: string | null;
  price: number | string;
  currency?: string;
  imageUrl?: string | null;
  allergens?: string[];
  spiceLevel?: "NONE" | "MILD" | "MEDIUM" | "HOT" | "EXTRA_HOT";
  isAvailable?: boolean;
  isVegetarian?: boolean;
  onAdd?: () => void;
  onSelect?: () => void;
  className?: string;
}

const spiceLabels: Record<NonNullable<FoodCardProps["spiceLevel"]>, string> = {
  NONE: "",
  MILD: "Mild",
  MEDIUM: "Medium",
  HOT: "Hot",
  EXTRA_HOT: "Extra Hot",
};

export function FoodCard({
  name,
  description,
  price,
  currency = "USD",
  imageUrl,
  allergens = [],
  spiceLevel = "NONE",
  isAvailable = true,
  isVegetarian = false,
  onAdd,
  onSelect,
  className,
}: FoodCardProps) {
  return (
    <div
      onClick={onSelect}
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs transition-all hover:border-zinc-300 hover:shadow-md",
        onSelect && "cursor-pointer",
        !isAvailable && "opacity-65",
        className
      )}
    >
      <div className="relative h-40 w-full bg-zinc-100 overflow-hidden">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sizedImage(imageUrl, 640)} loading="lazy" decoding="async"
            alt={name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-50 to-zinc-100 text-amber-700/50">
            <UtensilsCrossed className="h-8 w-8" />
          </div>
        )}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          {isVegetarian && <Badge variant="success">Veg</Badge>}
          {spiceLevel !== "NONE" && (
            <Badge variant="warning">
              <Flame className="h-3 w-3" />
              {spiceLabels[spiceLevel]}
            </Badge>
          )}
        </div>
        {!isAvailable && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/50">
            <Badge variant="neutral">Sold Out</Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-900 line-clamp-1">
              {name}
            </h3>
            <span className="text-sm font-bold text-zinc-900 tabular-nums shrink-0">
              {formatCurrency(price, currency)}
            </span>
          </div>
          {description && (
            <p className="mt-1 text-xs text-zinc-500 line-clamp-2">
              {description}
            </p>
          )}
          {allergens.length > 0 && (
            <p className="mt-2 text-[11px] font-medium text-amber-700">
              Allergens: {allergens.join(", ")}
            </p>
          )}
        </div>

        {onAdd && (
          <div className="mt-4 pt-3 border-t border-zinc-100 flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              disabled={!isAvailable}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={(e) => {
                e.stopPropagation();
                onAdd();
              }}
            >
              Add to order
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
