"use client";

import Link from "next/link";
import { AnimatedList } from "@/components/motion/AnimatedList";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Edit3,
  FolderPlus,
  Layers,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { useLiveRouterRefresh, useSyncedState } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { Badge } from "@/components/ui/Badge";
import { useUrlParam } from "@/components/navigation/useUrlParam";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { FoodCard } from "@/components/domain/FoodCard";
import { cn, formatCurrency } from "@/lib/utils";

export interface CategoryRow {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  _count: { items: number };
}

export interface StationOption {
  id: string;
  name: string;
  code: string;
  color: string;
}

export interface MenuItemRow {
  id: string;
  categoryId: string;
  kitchenStationId: string | null;
  name: string;
  description: string | null;
  basePrice: number;
  imageUrl: string | null;
  allergens: string[];
  spiceLevel: "NONE" | "MILD" | "MEDIUM" | "HOT" | "EXTRA_HOT";
  prepTimeMinutes: number;
  isVegetarian: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
  isAvailable: boolean;
  isFeatured: boolean;
  category: { id: string; name: string };
  kitchenStation: StationOption | null;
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
}

export interface ComboRow {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  comboPrice: number;
  originalPrice: number;
  badgeText: string | null;
  isActive: boolean;
  items: Array<{
    id: string;
    menuItemId: string;
    quantity: number;
    menuItem: { id: string; name: string; basePrice: number };
  }>;
}

const COMMON_ALLERGENS = [
  "Nuts",
  "Dairy",
  "Gluten",
  "Eggs",
  "Soy",
  "Shellfish",
  "Sesame",
];

const SIZE_PRESETS = [
  "Small",
  "Regular",
  "Medium",
  "Large",
  "Extra Large",
  "Family Size",
  "Personal",
  "Half",
  "Full",
  "Jumbo",
  "Kids",
  "Sharing",
] as const;

const MODIFIER_GROUP_PRESETS = [
  "Add-ons",
  "Toppings",
  "Sauces & Dips",
  "Cheese",
  "Spice Level",
  "Protein",
  "Sides",
  "Drinks",
  "Crust",
  "Preferences",
] as const;

const MODIFIER_OPTION_PRESETS = [
  "Extra Cheese",
  "Double Cheese",
  "Extra Sauce",
  "Garlic Mayo",
  "BBQ Sauce",
  "Spicy Mayo",
  "Ranch Dip",
  "Jalapenos",
  "Black Olives",
  "Mushrooms",
  "Sweet Corn",
  "Caramelized Onions",
  "Grilled Chicken",
  "Extra Patty",
  "Crispy Bacon",
  "Fries",
  "Coleslaw",
  "Garlic Bread",
  "Mild",
  "Medium",
  "Spicy",
  "Extra Spicy",
  "No Onions",
  "No Mayo",
] as const;

function PresetSelectField({
  value,
  onChange,
  presets,
  placeholder,
  customPlaceholder,
  className = "flex-1",
}: {
  value: string;
  onChange: (nextValue: string) => void;
  presets: readonly string[];
  placeholder: string;
  customPlaceholder: string;
  className?: string;
}) {
  const [isCustom, setIsCustom] = useState(
    () => Boolean(value) && !presets.includes(value)
  );

  if (isCustom) {
    return (
      <div className={`flex items-center gap-1 ${className}`}>
        <input
          type="text"
          placeholder={customPlaceholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 text-xs"
        />
        <button
          type="button"
          onClick={() => {
            setIsCustom(false);
            if (!presets.includes(value)) {
              onChange("");
            }
          }}
          title="Choose from presets"
          className="h-9 shrink-0 rounded-xl border border-zinc-200 bg-zinc-50 px-2 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
        >
          List
        </button>
      </div>
    );
  }

  return (
    <select
      value={presets.includes(value) ? value : ""}
      onChange={(e) => {
        const selected = e.target.value;
        if (selected === "__custom__") {
          setIsCustom(true);
          onChange("");
        } else {
          onChange(selected);
        }
      }}
      className={`h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 ${className}`}
    >
      <option value="">{placeholder}</option>
      {presets.map((preset) => (
        <option key={preset} value={preset}>
          {preset}
        </option>
      ))}
      <option value="__custom__">+ Custom...</option>
    </select>
  );
}

export function MenuManager({
  currency,
  initialCategories,
  initialItems,
  initialCombos,
  stations,
}: {
  currency: string;
  initialCategories: CategoryRow[];
  initialItems: MenuItemRow[];
  initialCombos: ComboRow[];
  stations: StationOption[];
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useUrlParam("tab", "items", ["items", "categories", "combos"]);
  const [categories, setCategories] = useSyncedState(initialCategories);
  const [items, setItems] = useSyncedState(initialItems);
  const [combos, setCombos] = useSyncedState(initialCombos);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("ALL");

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryRow | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catOrder, setCatOrder] = useState("0");
  const [catActive, setCatActive] = useState(true);
  const [catSaving, setCatSaving] = useState(false);

  // Dish modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemRow | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemCategoryId, setItemCategoryId] = useState("");
  const [itemStationId, setItemStationId] = useState("");
  const [itemPrice, setItemPrice] = useState("");
  const [itemPrepTime, setItemPrepTime] = useState("15");
  const [itemDesc, setItemDesc] = useState("");
  const [itemImageUrl, setItemImageUrl] = useState("");
  const [itemSpice, setItemSpice] = useState<MenuItemRow["spiceLevel"]>("NONE");
  const [itemAllergens, setItemAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState("");
  const [itemVeg, setItemVeg] = useState(false);
  const [itemVegan, setItemVegan] = useState(false);
  const [itemGf, setItemGf] = useState(false);
  const [itemFeatured, setItemFeatured] = useState(false);
  const [itemAvailable, setItemAvailable] = useState(true);
  const [itemVariants, setItemVariants] = useState<
    Array<{ name: string; priceDelta: string; isDefault: boolean }>
  >([]);
  const [itemModifiers, setItemModifiers] = useState<
    Array<{
      groupName: string;
      name: string;
      priceDelta: string;
      isRequired: boolean;
      maxSelect: string;
    }>
  >([]);
  const [itemSaving, setItemSaving] = useState(false);

  // Combo modal state
  const [comboModalOpen, setComboModalOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState<ComboRow | null>(null);
  const [comboName, setComboName] = useState("");
  const [comboDesc, setComboDesc] = useState("");
  const [comboPrice, setComboPrice] = useState("");
  const [comboBadge, setComboBadge] = useState("Best Value");
  const [comboActive, setComboActive] = useState(true);
  const [comboItems, setComboItems] = useState<
    Array<{ menuItemId: string; quantity: number }>
  >([]);
  const [comboSaving, setComboSaving] = useState(false);
  const { refresh: refreshPage, refreshing } = useLiveRouterRefresh(TOPICS.menu);

  const handleRefreshMenu = async () => {
    await refreshPage();
    toast({ variant: "success", title: "Menu refreshed" });
  };

  // ==========================================
  // CATEGORY HANDLERS
  // ==========================================
  function openCreateCategory() {
    setEditingCat(null);
    setCatName("");
    setCatDesc("");
    setCatOrder(String(categories.length + 1));
    setCatActive(true);
    setCatModalOpen(true);
  }

  function openEditCategory(cat: CategoryRow) {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatDesc(cat.description ?? "");
    setCatOrder(String(cat.sortOrder));
    setCatActive(cat.isActive);
    setCatModalOpen(true);
  }

  async function handleSaveCategory(event: React.FormEvent) {
    event.preventDefault();
    setCatSaving(true);
    try {
      const endpoint = editingCat
        ? `/api/menu/categories/${editingCat.id}`
        : "/api/menu/categories";
      const res = await fetch(endpoint, {
        method: editingCat ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName,
          description: catDesc,
          sortOrder: Number(catOrder) || 0,
          isActive: catActive,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Category error",
          description: body?.error?.message ?? "Unable to save category.",
        });
        return;
      }

      const saved = body.category as CategoryRow;
      setCategories((prev) =>
        editingCat
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [...prev, saved]
      );
      setCatModalOpen(false);
      toast({
        variant: "success",
        title: editingCat ? "Category updated" : "Category created",
        description: saved.name,
      });
      router.refresh();
    } finally {
      setCatSaving(false);
    }
  }

  async function handleDeleteCategory(cat: CategoryRow) {
    const res = await fetch(`/api/menu/categories/${cat.id}`, {
      method: "DELETE",
    });
    const body = await res.json();
    if (!res.ok) {
      toast({
        variant: "error",
        title: "Cannot delete category",
        description: body?.error?.message ?? "Failed to delete category.",
      });
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    toast({ variant: "info", title: `Deleted category "${cat.name}"` });
    router.refresh();
  }

  // ==========================================
  // DISH HANDLERS
  // ==========================================
  function openCreateItem() {
    if (categories.length === 0) {
      toast({
        variant: "info",
        title: "Create a category first",
        description: "Add at least one menu category before adding dishes.",
      });
      setActiveTab("categories");
      openCreateCategory();
      return;
    }
    setEditingItem(null);
    setItemName("");
    setItemCategoryId(categories[0]?.id ?? "");
    setItemStationId(stations[0]?.id ?? "");
    setItemPrice("");
    setItemPrepTime("15");
    setItemDesc("");
    setItemImageUrl("");
    setItemSpice("NONE");
    setItemAllergens([]);
    setItemVeg(false);
    setItemVegan(false);
    setItemGf(false);
    setItemFeatured(false);
    setItemAvailable(true);
    setItemVariants([]);
    setItemModifiers([]);
    setItemModalOpen(true);
  }

  function openEditItem(item: MenuItemRow) {
    setEditingItem(item);
    setItemName(item.name);
    setItemCategoryId(item.categoryId);
    setItemStationId(item.kitchenStationId ?? "");
    setItemPrice(String(item.basePrice));
    setItemPrepTime(String(item.prepTimeMinutes));
    setItemDesc(item.description ?? "");
    setItemImageUrl(item.imageUrl ?? "");
    setItemSpice(item.spiceLevel);
    setItemAllergens(item.allergens);
    setItemVeg(item.isVegetarian);
    setItemVegan(item.isVegan);
    setItemGf(item.isGlutenFree);
    setItemFeatured(item.isFeatured);
    setItemAvailable(item.isAvailable);
    setItemVariants(
      item.variants.map((v) => ({
        name: v.name,
        priceDelta: String(v.priceDelta),
        isDefault: v.isDefault,
      }))
    );
    setItemModifiers(
      item.modifiers.map((m) => ({
        groupName: m.groupName,
        name: m.name,
        priceDelta: String(m.priceDelta),
        isRequired: m.isRequired,
        maxSelect: String(m.maxSelect),
      }))
    );
    setItemModalOpen(true);
  }

  function toggleAllergen(tag: string) {
    setItemAllergens((prev) =>
      prev.includes(tag) ? prev.filter((a) => a !== tag) : [...prev, tag]
    );
  }

  async function handleSaveItem(event: React.FormEvent) {
    event.preventDefault();
    setItemSaving(true);
    try {
      const endpoint = editingItem
        ? `/api/menu/items/${editingItem.id}`
        : "/api/menu/items";

      const res = await fetch(endpoint, {
        method: editingItem ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: itemCategoryId,
          kitchenStationId: itemStationId,
          name: itemName,
          description: itemDesc,
          basePrice: Number(itemPrice),
          imageUrl: itemImageUrl,
          allergens: itemAllergens,
          spiceLevel: itemSpice,
          prepTimeMinutes: Number(itemPrepTime) || 15,
          isVegetarian: itemVeg,
          isVegan: itemVegan,
          isGlutenFree: itemGf,
          isFeatured: itemFeatured,
          isAvailable: itemAvailable,
          variants: itemVariants
            .filter((v) => v.name.trim())
            .map((v) => ({
              name: v.name.trim(),
              priceDelta: Number(v.priceDelta) || 0,
              isDefault: v.isDefault,
            })),
          modifiers: itemModifiers
            .filter((m) => m.name.trim() && m.groupName.trim())
            .map((m) => ({
              groupName: m.groupName.trim(),
              name: m.name.trim(),
              priceDelta: Number(m.priceDelta) || 0,
              isRequired: m.isRequired,
              maxSelect: Number(m.maxSelect) || 1,
            })),
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save dish",
          description: body?.error?.message ?? "Check dish details.",
        });
        return;
      }

      const saved = body.item as MenuItemRow;
      setItems((prev) =>
        editingItem
          ? prev.map((i) => (i.id === saved.id ? saved : i))
          : [saved, ...prev]
      );
      setItemModalOpen(false);
      toast({
        variant: "success",
        title: editingItem ? "Dish updated" : "Dish added to menu",
        description: saved.name,
      });
      router.refresh();
    } finally {
      setItemSaving(false);
    }
  }

  async function handleToggleAvailability(item: MenuItemRow) {
    const res = await fetch(`/api/menu/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !item.isAvailable }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Failed to update availability" });
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.id === item.id ? { ...i, isAvailable: !i.isAvailable } : i
      )
    );
    toast({
      variant: "info",
      title: !item.isAvailable ? "Marked available" : "Marked sold out",
      description: item.name,
    });
  }

  async function handleDeleteItem(item: MenuItemRow) {
    const res = await fetch(`/api/menu/items/${item.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not delete dish" });
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    toast({ variant: "info", title: `Removed "${item.name}"` });
    router.refresh();
  }

  // ==========================================
  // COMBO HANDLERS
  // ==========================================
  function openCreateCombo() {
    if (items.length === 0) {
      toast({
        variant: "info",
        title: "Add dishes first",
        description: "Create at least one menu dish before bundling a combo.",
      });
      setActiveTab("items");
      return;
    }
    setEditingCombo(null);
    setComboName("");
    setComboDesc("");
    setComboPrice("");
    setComboBadge("Best Value");
    setComboActive(true);
    setComboItems([{ menuItemId: items[0].id, quantity: 1 }]);
    setComboModalOpen(true);
  }

  function openEditCombo(combo: ComboRow) {
    setEditingCombo(combo);
    setComboName(combo.name);
    setComboDesc(combo.description ?? "");
    setComboPrice(String(combo.comboPrice));
    setComboBadge(combo.badgeText ?? "");
    setComboActive(combo.isActive);
    setComboItems(
      combo.items.map((ci) => ({
        menuItemId: ci.menuItemId,
        quantity: ci.quantity,
      }))
    );
    setComboModalOpen(true);
  }

  const computedComboOriginal = comboItems.reduce((sum, ci) => {
    const found = items.find((i) => i.id === ci.menuItemId);
    return sum + (found?.basePrice ?? 0) * ci.quantity;
  }, 0);

  async function handleSaveCombo(event: React.FormEvent) {
    event.preventDefault();
    setComboSaving(true);
    try {
      const endpoint = editingCombo
        ? `/api/menu/combos/${editingCombo.id}`
        : "/api/menu/combos";

      const res = await fetch(endpoint, {
        method: editingCombo ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: comboName,
          description: comboDesc,
          comboPrice: Number(comboPrice),
          badgeText: comboBadge,
          isActive: comboActive,
          items: comboItems,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Combo error",
          description: body?.error?.message ?? "Unable to save combo deal.",
        });
        return;
      }

      const saved = body.combo as ComboRow;
      setCombos((prev) =>
        editingCombo
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...prev]
      );
      setComboModalOpen(false);
      toast({
        variant: "success",
        title: editingCombo ? "Combo updated" : "Combo deal created",
        description: saved.name,
      });
      router.refresh();
    } finally {
      setComboSaving(false);
    }
  }

  async function handleDeleteCombo(combo: ComboRow) {
    const res = await fetch(`/api/menu/combos/${combo.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not delete combo" });
      return;
    }
    setCombos((prev) => prev.filter((c) => c.id !== combo.id));
    toast({ variant: "info", title: `Removed combo "${combo.name}"` });
    router.refresh();
  }

  const filteredItems = items.filter((item) => {
    const matchesCat =
      selectedCategoryFilter === "ALL" ||
      item.categoryId === selectedCategoryFilter;
    const matchesSearch =
      !searchQuery.trim() ||
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description ?? "")
        .toLowerCase()
        .includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">
            Menu & Combo Engineering
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            {items.length} dishes · {categories.length} categories ·{" "}
            {combos.length} combo deals
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Button
            variant="outline"
            size="sm"
            className="h-9 justify-center whitespace-nowrap"
            leftIcon={<FolderPlus className="h-4 w-4" />}
            onClick={openCreateCategory}
          >
            New Category
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 justify-center whitespace-nowrap"
            leftIcon={<PackagePlus className="h-4 w-4" />}
            onClick={openCreateCombo}
          >
            New Combo
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="h-9 justify-center whitespace-nowrap"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateItem}
          >
            Add Dish
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 justify-center whitespace-nowrap sm:ml-auto"
            disabled={refreshing}
            leftIcon={
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            }
            onClick={() => void handleRefreshMenu()}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="space-y-3">
        <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-zinc-200 bg-white p-1">
          {[
            { id: "items", label: `Dishes (${items.length})` },
            { id: "categories", label: `Categories (${categories.length})` },
            { id: "combos", label: `Combo Deals (${combos.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                setActiveTab(tab.id as "items" | "categories" | "combos")
              }
              className={`h-8 rounded-lg px-2 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "items" && (
          <div className="flex flex-wrap items-center gap-2.5 w-full">
            <div className="min-w-0 flex-1">
              <Input
                placeholder="Search dishes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800"
            >
              <option value="ALL">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: DISHES */}
      {activeTab === "items" && (
        <>
          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
              <UtensilsCrossed className="mx-auto h-8 w-8 text-zinc-400" />
              <p className="mt-3 text-sm font-semibold text-zinc-900">
                No dishes found
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Add categories and dishes with allergens, spice levels, size
                variants, and add-ons.
              </p>
              <Button
                className="mt-4"
                variant="secondary"
                size="sm"
                onClick={openCreateItem}
              >
                Add First Dish
              </Button>
            </div>
          ) : (
            <AnimatedList className="motion-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map((item) => (
                <div key={item.id} className="flex flex-col">
                  <FoodCard
                    name={item.name}
                    description={item.description}
                    price={item.basePrice}
                    currency={currency}
                    imageUrl={item.imageUrl}
                    allergens={item.allergens}
                    spiceLevel={item.spiceLevel}
                    isAvailable={item.isAvailable}
                    isVegetarian={item.isVegetarian}
                    onSelect={() => openEditItem(item)}
                  />
                  <div className="mt-2 flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral">{item.category.name}</Badge>
                      {item.kitchenStation && (
                        <Badge variant="info">{item.kitchenStation.code}</Badge>
                      )}
                      {item.variants.length > 0 && (
                        <span className="text-[11px] text-zinc-500">
                          {item.variants.length} sizes
                        </span>
                      )}
                      {item.modifiers.length > 0 && (
                        <span className="text-[11px] text-zinc-500">
                          · {item.modifiers.length} add-ons
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleAvailability(item)}
                        className="rounded-md px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                      >
                        {item.isAvailable ? "Mark Sold Out" : "Restock"}
                      </button>
                      <Link
                        href={`/dashboard/marketing?itemId=${item.id}`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
                        title="Generate AI Social Media Post"
                      >
                        <Sparkles className="h-3 w-3" />
                        AI Post
                      </Link>
                      <Link
                        href={`/dashboard/inventory/recipes?dish=${item.id}`}
                        className="rounded-md px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
                      >
                        Recipe &amp; cost
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEditItem(item)}
                        aria-label={`Edit ${item.name}`}
                        className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item)}
                        aria-label={`Delete ${item.name}`}
                        className="rounded-md p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </AnimatedList>
          )}
        </>
      )}

      {/* TAB 2: CATEGORIES */}
      {activeTab === "categories" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-zinc-900">
                        {cat.name}
                      </h3>
                      <p className="text-xs text-zinc-500">
                        Order #{cat.sortOrder} · {cat._count.items} dish(es)
                      </p>
                    </div>
                  </div>
                  <Badge variant={cat.isActive ? "success" : "neutral"}>
                    {cat.isActive ? "Visible" : "Hidden"}
                  </Badge>
                </div>
                {cat.description && (
                  <p className="mt-3 text-xs text-zinc-600">
                    {cat.description}
                  </p>
                )}
              </div>

              <div className="mt-4 flex justify-end gap-1 border-t border-zinc-100 pt-3">
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  onClick={() => openEditCategory(cat)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 hover:bg-rose-50"
                  onClick={() => handleDeleteCategory(cat)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {categories.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-zinc-900">
                No menu categories yet
              </p>
              <Button
                className="mt-3"
                size="sm"
                variant="secondary"
                onClick={openCreateCategory}
              >
                Create First Category
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COMBO DEALS */}
      {activeTab === "combos" && (
        <AnimatedList className="motion-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {combos.map((combo) => (
            <div
              key={combo.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-zinc-900">
                        {combo.name}
                      </h3>
                      {combo.badgeText && (
                        <Badge variant="warning">
                          <Sparkles className="h-3 w-3" />
                          {combo.badgeText}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="text-base font-bold text-zinc-900 tabular-nums">
                        {formatCurrency(combo.comboPrice, currency)}
                      </span>
                      <span className="text-xs text-zinc-400 line-through tabular-nums">
                        {formatCurrency(combo.originalPrice, currency)}
                      </span>
                    </div>
                  </div>
                  <Badge variant={combo.isActive ? "success" : "neutral"}>
                    {combo.isActive ? "Active" : "Paused"}
                  </Badge>
                </div>

                {combo.description && (
                  <p className="mt-2 text-xs text-zinc-600">
                    {combo.description}
                  </p>
                )}

                <ul className="mt-3 space-y-1 border-t border-zinc-100 pt-3 text-xs text-zinc-700">
                  {combo.items.map((ci) => (
                    <li key={ci.id} className="flex justify-between">
                      <span>{ci.menuItem.name}</span>
                      <span className="font-mono font-semibold">
                        x{ci.quantity}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 flex justify-end gap-1 border-t border-zinc-100 pt-3">
                <Link
                  href={`/dashboard/marketing?comboId=${combo.id}`}
                  className="mr-auto inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate AI Post
                </Link>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  onClick={() => openEditCombo(combo)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 hover:bg-rose-50"
                  onClick={() => handleDeleteCombo(combo)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {combos.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-zinc-900">
                No combo deals created yet
              </p>
              <Button
                className="mt-3"
                size="sm"
                variant="secondary"
                onClick={openCreateCombo}
              >
                Create First Combo Deal
              </Button>
            </div>
          )}
        </AnimatedList>
      )}

      {/* CATEGORY MODAL */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? "Edit Menu Category" : "New Menu Category"}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <Input
            label="Category Name"
            placeholder="Signature Burgers"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            required
          />
          <Input
            label="Description (Optional)"
            placeholder="Flame-grilled patties served on toasted brioche"
            value={catDesc}
            onChange={(e) => setCatDesc(e.target.value)}
          />
          <Input
            label="Display Order"
            type="number"
            min="0"
            value={catOrder}
            onChange={(e) => setCatOrder(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={catActive}
              onChange={(e) => setCatActive(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Visible on customer QR menu
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCatModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={catSaving}>
              Save Category
            </Button>
          </div>
        </form>
      </Modal>

      {/* DISH MODAL */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        size="lg"
        title={editingItem ? "Edit Menu Dish" : "Add Menu Dish"}
        description="Configure pricing, kitchen routing, allergens, size variants, and add-ons."
      >
        <form
          onSubmit={handleSaveItem}
          className="max-h-[75vh] space-y-4 overflow-y-auto pr-1"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Dish Name"
              placeholder="Smoked Truffle Burger"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              required
            />
            <Input
              label={`Base Price (${currency})`}
              type="number"
              min="0.01"
              step="0.01"
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Category *
              </label>
              <select
                value={itemCategoryId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setItemCategoryId(nextId);
                  const nextCat =
                    categories.find((c) => c.id === nextId)?.name ?? "";
                  if (
                    /ice\s*cream|dessert|cake|beverage|drink|coffee|tea|shake|smoothie|sweet|bakery|juice|pastry/i.test(
                      nextCat
                    )
                  ) {
                    setItemSpice("NONE");
                  }
                }}
                required
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Kitchen Station
              </label>
              <select
                value={itemStationId}
                onChange={(e) => setItemStationId(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const selectedCatName =
                categories.find((c) => c.id === itemCategoryId)?.name ?? "";
              const isNonSavory =
                /ice\s*cream|dessert|cake|beverage|drink|coffee|tea|shake|smoothie|sweet|bakery|juice|pastry/i.test(
                  selectedCatName
                );
              return (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
                    Spice Level
                  </label>
                  {isNonSavory ? (
                    <div className="flex h-10 w-full items-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-500">
                      N/A for {selectedCatName || "this category"}
                    </div>
                  ) : (
                    <select
                      value={itemSpice}
                      onChange={(e) =>
                        setItemSpice(e.target.value as MenuItemRow["spiceLevel"])
                      }
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                    >
                      <option value="NONE">None</option>
                      <option value="MILD">Mild</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HOT">Hot</option>
                      <option value="EXTRA_HOT">Extra Hot</option>
                    </select>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ImageUploadField
              label="Dish Image (Optional)"
              folder="menu"
              placeholder="https://... or upload dish photo"
              value={itemImageUrl}
              onChange={setItemImageUrl}
            />
            <Input
              label="Prep Time (Minutes)"
              type="number"
              min="1"
              value={itemPrepTime}
              onChange={(e) => setItemPrepTime(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Description
            </label>
            <textarea
              rows={2}
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              placeholder="Aged cheddar, caramelized onions, house truffle aioli..."
              className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          {/* Allergens */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Allergen Disclosures
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_ALLERGENS.map((allergen) => {
                const selected = itemAllergens.includes(allergen);
                return (
                  <button
                    key={allergen}
                    type="button"
                    onClick={() => toggleAllergen(allergen)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      selected
                        ? "border-amber-600 bg-amber-50 text-amber-800"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    {allergen}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add custom allergen (e.g. Mustard)"
                value={customAllergen}
                onChange={(e) => setCustomAllergen(e.target.value)}
                className="h-9 flex-1 rounded-xl border border-zinc-200 px-3 text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const trimmed = customAllergen.trim();
                  if (trimmed && !itemAllergens.includes(trimmed)) {
                    setItemAllergens((prev) => [...prev, trimmed]);
                  }
                  setCustomAllergen("");
                }}
              >
                Add
              </Button>
            </div>
          </div>

          {/* Dietary flags */}
          <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-zinc-700">
            {[
              { label: "Vegetarian", state: itemVeg, setter: setItemVeg },
              { label: "Vegan", state: itemVegan, setter: setItemVegan },
              { label: "Gluten-Free", state: itemGf, setter: setItemGf },
              { label: "Featured", state: itemFeatured, setter: setItemFeatured },
              {
                label: "Available Now",
                state: itemAvailable,
                setter: setItemAvailable,
              },
            ].map((flag) => (
              <label
                key={flag.label}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={flag.state}
                  onChange={(e) => flag.setter(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                {flag.label}
              </label>
            ))}
          </div>

          {/* Size Variants */}
          <div className="space-y-2 border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-zinc-600">
                Sizes / Variants
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setItemVariants((prev) => {
                    const used = new Set(prev.map((v) => v.name));
                    const nextSize =
                      SIZE_PRESETS.find((s) => !used.has(s)) ?? "Large";
                    return [
                      ...prev,
                      {
                        name: prev.length === 0 ? "Regular" : nextSize,
                        priceDelta: prev.length === 0 ? "0" : "3.00",
                        isDefault: prev.length === 0,
                      },
                    ];
                  })
                }
              >
                + Add Size
              </Button>
            </div>
            {itemVariants.map((variant, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <PresetSelectField
                  value={variant.name}
                  onChange={(nextName) =>
                    setItemVariants((prev) =>
                      prev.map((v, i) =>
                        i === idx ? { ...v, name: nextName } : v
                      )
                    )
                  }
                  presets={SIZE_PRESETS}
                  placeholder="Select size..."
                  customPlaceholder="Custom size (e.g. Half Plate)"
                  className="flex-1 min-w-0"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="+ Price"
                  value={variant.priceDelta}
                  onChange={(e) =>
                    setItemVariants((prev) =>
                      prev.map((v, i) =>
                        i === idx ? { ...v, priceDelta: e.target.value } : v
                      )
                    )
                  }
                  className="h-9 w-28 rounded-xl border border-zinc-200 px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setItemVariants((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Customization Modifiers */}
          <div className="space-y-2 border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-zinc-600">
                Customization Add-ons
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setItemModifiers((prev) => [
                    ...prev,
                    {
                      groupName: "Add-ons",
                      name: "",
                      priceDelta: "1.50",
                      isRequired: false,
                      maxSelect: "1",
                    },
                  ])
                }
              >
                + Add Modifier
              </Button>
            </div>
            {(() => {
              const catName =
                categories.find((c) => c.id === itemCategoryId)?.name ?? "";
              const isDessert =
                /ice\s*cream|dessert|cake|sweet|bakery|pastry/i.test(catName);
              const isBeverage =
                /beverage|drink|coffee|tea|shake|smoothie|juice/i.test(catName);
              const suggestedGroup = isDessert
                ? "Toppings"
                : isBeverage
                  ? "Drink Customizations"
                  : "Add-ons";
              const quickChips = isDessert
                ? [
                    "Sprinkles",
                    "Hot Fudge",
                    "Whipped Cream",
                    "Caramel Drizzle",
                    "Crushed Nuts",
                    "Extra Scoop",
                  ]
                : isBeverage
                  ? [
                      "Oat Milk",
                      "Extra Espresso Shot",
                      "Less Ice",
                      "Sugar-Free Syrup",
                      "Whipped Cream",
                    ]
                  : [
                      "Extra Cheese",
                      "Garlic Mayo Dip",
                      "Grilled Jalapeños",
                      "Double Patty",
                      "Truffle Fries",
                    ];
              return (
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Suggested ({catName || "Menu"}):
                  </span>
                  {quickChips.map((chip) => {
                    const exists = itemModifiers.some(
                      (m) => m.name.toLowerCase() === chip.toLowerCase()
                    );
                    return (
                      <button
                        key={chip}
                        type="button"
                        disabled={exists}
                        onClick={() =>
                          setItemModifiers((prev) => [
                            ...prev,
                            {
                              groupName: suggestedGroup,
                              name: chip,
                              priceDelta: "1.50",
                              isRequired: false,
                              maxSelect: "1",
                            },
                          ])
                        }
                        className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-40 cursor-pointer"
                      >
                        + {chip}
                      </button>
                    );
                  })}
                </div>
              );
            })()}
            {itemModifiers.map((mod, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <PresetSelectField
                  value={mod.groupName}
                  onChange={(nextGroup) =>
                    setItemModifiers((prev) =>
                      prev.map((m, i) =>
                        i === idx ? { ...m, groupName: nextGroup } : m
                      )
                    )
                  }
                  presets={MODIFIER_GROUP_PRESETS}
                  placeholder="Group..."
                  customPlaceholder="Custom group (e.g. Crust)"
                  className="w-36"
                />
                <PresetSelectField
                  value={mod.name}
                  onChange={(nextOption) =>
                    setItemModifiers((prev) =>
                      prev.map((m, i) =>
                        i === idx ? { ...m, name: nextOption } : m
                      )
                    )
                  }
                  presets={MODIFIER_OPTION_PRESETS}
                  placeholder="Select add-on..."
                  customPlaceholder="Custom add-on (e.g. Truffle Oil)"
                  className="flex-1 min-w-[150px]"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="+ Price"
                  value={mod.priceDelta}
                  onChange={(e) =>
                    setItemModifiers((prev) =>
                      prev.map((m, i) =>
                        i === idx ? { ...m, priceDelta: e.target.value } : m
                      )
                    )
                  }
                  className="h-9 w-24 rounded-xl border border-zinc-200 px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setItemModifiers((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3">
            <Button variant="outline" onClick={() => setItemModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={itemSaving}>
              {editingItem ? "Save Dish" : "Create Dish"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* COMBO DEAL MODAL */}
      <Modal
        open={comboModalOpen}
        onClose={() => setComboModalOpen(false)}
        title={editingCombo ? "Edit Combo Deal" : "Create Combo Deal"}
      >
        <form onSubmit={handleSaveCombo} className="space-y-4">
          <Input
            label="Combo Title"
            placeholder="Lunch Duo Special"
            value={comboName}
            onChange={(e) => setComboName(e.target.value)}
            required
          />
          <Input
            label="Description (Optional)"
            placeholder="Any classic burger + loaded fries + soft drink"
            value={comboDesc}
            onChange={(e) => setComboDesc(e.target.value)}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={`Combo Price (${currency})`}
              type="number"
              min="0.01"
              step="0.01"
              value={comboPrice}
              onChange={(e) => setComboPrice(e.target.value)}
              hint={`Original sum: ${formatCurrency(computedComboOriginal, currency)}`}
              required
            />
            <Input
              label="Promo Badge"
              placeholder="Save 20%"
              value={comboBadge}
              onChange={(e) => setComboBadge(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-zinc-600">
                Included Dishes
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  items[0] &&
                  setComboItems((prev) => [
                    ...prev,
                    { menuItemId: items[0].id, quantity: 1 },
                  ])
                }
              >
                + Add Item
              </Button>
            </div>
            {comboItems.map((ci, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={ci.menuItemId}
                  onChange={(e) =>
                    setComboItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, menuItemId: e.target.value } : row
                      )
                    )
                  }
                  className="h-9 flex-1 rounded-xl border border-zinc-200 px-3 text-xs"
                >
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({formatCurrency(i.basePrice, currency)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={ci.quantity}
                  onChange={(e) =>
                    setComboItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, quantity: Number(e.target.value) || 1 }
                          : row
                      )
                    )
                  }
                  className="h-9 w-16 rounded-xl border border-zinc-200 px-2 text-center text-xs"
                />
                {comboItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setComboItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={comboActive}
              onChange={(e) => setComboActive(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Active on customer QR menu
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setComboModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={comboSaving}>
              Save Combo
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
