import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { recordStaffActivitySafe } from "@/lib/activity";
import type {
  ComboDealInput,
  MenuCategoryInput,
  MenuItemInput,
} from "@/lib/validations/restaurant";

// ==========================================
// CATEGORIES
// ==========================================

export async function listMenuCategories(restaurantId: string) {
  return prisma.menuCategory.findMany({
    where: { restaurantId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      _count: { select: { items: true } },
    },
  });
}

export async function createMenuCategory(
  restaurantId: string,
  userId: string,
  input: MenuCategoryInput
) {
  const existing = await prisma.menuCategory.findUnique({
    where: {
      restaurantId_name: {
        restaurantId,
        name: input.name,
      },
    },
  });

  if (existing) {
    throw new ConflictError(`Category "${input.name}" already exists.`, {
      name: ["A category with this name already exists."],
    });
  }

  return prisma.$transaction(async (tx) => {
    const category = await tx.menuCategory.create({
      data: {
        restaurantId,
        name: input.name,
        description: input.description || null,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
      include: { _count: { select: { items: true } } },
    });

    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Created menu category "${category.name}"`,
        entityType: "MenuCategory",
        entityId: category.id,
      });

    return category;
  });
}

export async function updateMenuCategory(
  restaurantId: string,
  categoryId: string,
  userId: string,
  input: MenuCategoryInput
) {
  const existing = await prisma.menuCategory.findFirst({
    where: { id: categoryId, restaurantId },
  });
  if (!existing) {
    throw new NotFoundError("Menu category not found.");
  }

  if (input.name !== existing.name) {
    const duplicate = await prisma.menuCategory.findUnique({
      where: {
        restaurantId_name: { restaurantId, name: input.name },
      },
    });
    if (duplicate) {
      throw new ConflictError(`Category "${input.name}" already exists.`, {
        name: ["A category with this name already exists."],
      });
    }
  }

  return prisma.$transaction(async (tx) => {
    const category = await tx.menuCategory.update({
      where: { id: categoryId },
      data: {
        name: input.name,
        description: input.description || null,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
      include: { _count: { select: { items: true } } },
    });

    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Updated menu category "${category.name}"`,
        entityType: "MenuCategory",
        entityId: category.id,
      });

    return category;
  });
}

export async function deleteMenuCategory(
  restaurantId: string,
  categoryId: string,
  userId: string
) {
  const existing = await prisma.menuCategory.findFirst({
    where: { id: categoryId, restaurantId },
    include: { _count: { select: { items: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Menu category not found.");
  }
  if (existing._count.items > 0) {
    throw new AppError(
      "Move or delete dishes in this category before deleting it.",
      400,
      "CATEGORY_NOT_EMPTY"
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.menuCategory.delete({ where: { id: categoryId } });
    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Deleted menu category "${existing.name}"`,
        entityType: "MenuCategory",
        entityId: categoryId,
      });
  });

  return { deleted: true };
}

// ==========================================
// MENU ITEMS (WITH VARIANTS & MODIFIERS)
// ==========================================

export async function listMenuItems(restaurantId: string) {
  const items = await prisma.menuItem.findMany({
    where: { restaurantId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    include: {
      category: { select: { id: true, name: true } },
      kitchenStation: {
        select: { id: true, name: true, code: true, color: true },
      },
      variants: { orderBy: { sortOrder: "asc" } },
      modifiers: { orderBy: { sortOrder: "asc" } },
    },
  });

  return items.map((item) => ({
    ...item,
    basePrice: Number(item.basePrice),
    variants: item.variants.map((v) => ({
      ...v,
      priceDelta: Number(v.priceDelta),
    })),
    modifiers: item.modifiers.map((m) => ({
      ...m,
      priceDelta: Number(m.priceDelta),
    })),
  }));
}

async function assertCategoryAndStationBelongToTenant(
  restaurantId: string,
  categoryId: string,
  kitchenStationId?: string
) {
  const category = await prisma.menuCategory.findFirst({
    where: { id: categoryId, restaurantId },
    select: { id: true },
  });
  if (!category) {
    throw new NotFoundError("Selected menu category not found.");
  }

  if (kitchenStationId) {
    const station = await prisma.kitchenStation.findFirst({
      where: { id: kitchenStationId, restaurantId },
      select: { id: true },
    });
    if (!station) {
      throw new NotFoundError("Selected kitchen station not found.");
    }
  }
}

export async function createMenuItem(
  restaurantId: string,
  userId: string,
  input: MenuItemInput
) {
  await assertCategoryAndStationBelongToTenant(
    restaurantId,
    input.categoryId,
    input.kitchenStationId || undefined
  );

  const created = await prisma.$transaction(async (tx) => {
    const item = await tx.menuItem.create({
      data: {
        restaurantId,
        categoryId: input.categoryId,
        kitchenStationId: input.kitchenStationId || null,
        name: input.name,
        description: input.description || null,
        basePrice: input.basePrice,
        imageUrl: input.imageUrl || null,
        allergens: input.allergens,
        spiceLevel: input.spiceLevel,
        prepTimeMinutes: input.prepTimeMinutes,
        isVegetarian: input.isVegetarian,
        isVegan: input.isVegan,
        isGlutenFree: input.isGlutenFree,
        isAvailable: input.isAvailable,
        isFeatured: input.isFeatured,
        variants: {
          create: input.variants.map((v, idx) => ({
            name: v.name,
            priceDelta: v.priceDelta,
            isDefault: v.isDefault,
            sortOrder: idx,
          })),
        },
        modifiers: {
          create: input.modifiers.map((m, idx) => ({
            groupName: m.groupName,
            name: m.name,
            priceDelta: m.priceDelta,
            isRequired: m.isRequired,
            maxSelect: m.maxSelect,
            sortOrder: idx,
          })),
        },
      },
      include: {
        category: { select: { id: true, name: true } },
        kitchenStation: {
          select: { id: true, name: true, code: true, color: true },
        },
        variants: { orderBy: { sortOrder: "asc" } },
        modifiers: { orderBy: { sortOrder: "asc" } },
      },
    });

    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Added dish "${item.name}" to menu`,
        entityType: "MenuItem",
        entityId: item.id,
      });

    return item;
  });

  return {
    ...created,
    basePrice: Number(created.basePrice),
    variants: created.variants.map((v) => ({
      ...v,
      priceDelta: Number(v.priceDelta),
    })),
    modifiers: created.modifiers.map((m) => ({
      ...m,
      priceDelta: Number(m.priceDelta),
    })),
  };
}

export async function updateMenuItem(
  restaurantId: string,
  itemId: string,
  userId: string,
  input: MenuItemInput
) {
  const existing = await prisma.menuItem.findFirst({
    where: { id: itemId, restaurantId },
  });
  if (!existing) {
    throw new NotFoundError("Menu item not found.");
  }

  await assertCategoryAndStationBelongToTenant(
    restaurantId,
    input.categoryId,
    input.kitchenStationId || undefined
  );

  const updated = await prisma.$transaction(async (tx) => {
    await tx.menuItemVariant.deleteMany({ where: { menuItemId: itemId } });
    await tx.menuItemModifier.deleteMany({ where: { menuItemId: itemId } });

    const item = await tx.menuItem.update({
      where: { id: itemId },
      data: {
        categoryId: input.categoryId,
        kitchenStationId: input.kitchenStationId || null,
        name: input.name,
        description: input.description || null,
        basePrice: input.basePrice,
        imageUrl: input.imageUrl || null,
        allergens: input.allergens,
        spiceLevel: input.spiceLevel,
        prepTimeMinutes: input.prepTimeMinutes,
        isVegetarian: input.isVegetarian,
        isVegan: input.isVegan,
        isGlutenFree: input.isGlutenFree,
        isAvailable: input.isAvailable,
        // A manual switch takes the dish out of automatic restocking.
        ...(input.isAvailable !== existing.isAvailable ? { soldOutByStock: false } : {}),
        isFeatured: input.isFeatured,
        variants: {
          create: input.variants.map((v, idx) => ({
            name: v.name,
            priceDelta: v.priceDelta,
            isDefault: v.isDefault,
            sortOrder: idx,
          })),
        },
        modifiers: {
          create: input.modifiers.map((m, idx) => ({
            groupName: m.groupName,
            name: m.name,
            priceDelta: m.priceDelta,
            isRequired: m.isRequired,
            maxSelect: m.maxSelect,
            sortOrder: idx,
          })),
        },
      },
      include: {
        category: { select: { id: true, name: true } },
        kitchenStation: {
          select: { id: true, name: true, code: true, color: true },
        },
        variants: { orderBy: { sortOrder: "asc" } },
        modifiers: { orderBy: { sortOrder: "asc" } },
      },
    });

    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Updated menu item "${item.name}"`,
        entityType: "MenuItem",
        entityId: item.id,
      });

    return item;
  });

  return {
    ...updated,
    basePrice: Number(updated.basePrice),
    variants: updated.variants.map((v) => ({
      ...v,
      priceDelta: Number(v.priceDelta),
    })),
    modifiers: updated.modifiers.map((m) => ({
      ...m,
      priceDelta: Number(m.priceDelta),
    })),
  };
}

export async function toggleMenuItemAvailability(
  restaurantId: string,
  itemId: string,
  isAvailable: boolean
) {
  const existing = await prisma.menuItem.findFirst({
    where: { id: itemId, restaurantId },
  });
  if (!existing) {
    throw new NotFoundError("Menu item not found.");
  }

  const updated = await prisma.menuItem.update({
    where: { id: itemId },
    data: { isAvailable, soldOutByStock: false },
  });

  return { ...updated, basePrice: Number(updated.basePrice) };
}

export async function deleteMenuItem(
  restaurantId: string,
  itemId: string,
  userId: string
) {
  const existing = await prisma.menuItem.findFirst({
    where: { id: itemId, restaurantId },
  });
  if (!existing) {
    throw new NotFoundError("Menu item not found.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.menuItem.delete({ where: { id: itemId } });
    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Removed dish "${existing.name}" from menu`,
        entityType: "MenuItem",
        entityId: itemId,
      });
  });

  return { deleted: true };
}

// ==========================================
// COMBO DEALS
// ==========================================

export async function listComboDeals(restaurantId: string) {
  const combos = await prisma.comboDeal.findMany({
    where: { restaurantId },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        include: {
          menuItem: {
            select: { id: true, name: true, basePrice: true },
          },
        },
      },
    },
  });

  return combos.map((c) => ({
    ...c,
    comboPrice: Number(c.comboPrice),
    originalPrice: Number(c.originalPrice),
    items: c.items.map((ci) => ({
      ...ci,
      menuItem: {
        ...ci.menuItem,
        basePrice: Number(ci.menuItem.basePrice),
      },
    })),
  }));
}

async function computeOriginalPriceForCombo(
  restaurantId: string,
  items: ComboDealInput["items"]
) {
  const menuItemIds = items.map((i) => i.menuItemId);
  const dbItems = await prisma.menuItem.findMany({
    where: { restaurantId, id: { in: menuItemIds } },
    select: { id: true, basePrice: true },
  });

  const priceMap = new Map(dbItems.map((i) => [i.id, Number(i.basePrice)]));
  for (const item of items) {
    if (!priceMap.has(item.menuItemId)) {
      throw new NotFoundError("One or more selected combo dishes do not exist.");
    }
  }

  return items.reduce(
    (sum, item) => sum + (priceMap.get(item.menuItemId) ?? 0) * item.quantity,
    0
  );
}

export async function createComboDeal(
  restaurantId: string,
  userId: string,
  input: ComboDealInput
) {
  const originalPrice = await computeOriginalPriceForCombo(
    restaurantId,
    input.items
  );

  const created = await prisma.$transaction(async (tx) => {
    const combo = await tx.comboDeal.create({
      data: {
        restaurantId,
        name: input.name,
        description: input.description || null,
        imageUrl: input.imageUrl || null,
        comboPrice: input.comboPrice,
        originalPrice,
        badgeText: input.badgeText || null,
        isActive: input.isActive,
        items: {
          create: input.items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
          })),
        },
      },
      include: {
        items: {
          include: {
            menuItem: { select: { id: true, name: true, basePrice: true } },
          },
        },
      },
    });

    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Created combo deal "${combo.name}"`,
        entityType: "ComboDeal",
        entityId: combo.id,
      });

    return combo;
  });

  return {
    ...created,
    comboPrice: Number(created.comboPrice),
    originalPrice: Number(created.originalPrice),
    items: created.items.map((ci) => ({
      ...ci,
      menuItem: { ...ci.menuItem, basePrice: Number(ci.menuItem.basePrice) },
    })),
  };
}

export async function updateComboDeal(
  restaurantId: string,
  comboId: string,
  userId: string,
  input: ComboDealInput
) {
  const existing = await prisma.comboDeal.findFirst({
    where: { id: comboId, restaurantId },
  });
  if (!existing) {
    throw new NotFoundError("Combo deal not found.");
  }

  const originalPrice = await computeOriginalPriceForCombo(
    restaurantId,
    input.items
  );

  const updated = await prisma.$transaction(async (tx) => {
    await tx.comboDealItem.deleteMany({ where: { comboDealId: comboId } });

    const combo = await tx.comboDeal.update({
      where: { id: comboId },
      data: {
        name: input.name,
        description: input.description || null,
        imageUrl: input.imageUrl || null,
        comboPrice: input.comboPrice,
        originalPrice,
        badgeText: input.badgeText || null,
        isActive: input.isActive,
        items: {
          create: input.items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
          })),
        },
      },
      include: {
        items: {
          include: {
            menuItem: { select: { id: true, name: true, basePrice: true } },
          },
        },
      },
    });

    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Updated combo deal "${combo.name}"`,
        entityType: "ComboDeal",
        entityId: combo.id,
      });

    return combo;
  });

  return {
    ...updated,
    comboPrice: Number(updated.comboPrice),
    originalPrice: Number(updated.originalPrice),
    items: updated.items.map((ci) => ({
      ...ci,
      menuItem: { ...ci.menuItem, basePrice: Number(ci.menuItem.basePrice) },
    })),
  };
}

export async function deleteComboDeal(
  restaurantId: string,
  comboId: string,
  userId: string
) {
  const existing = await prisma.comboDeal.findFirst({
    where: { id: comboId, restaurantId },
  });
  if (!existing) {
    throw new NotFoundError("Combo deal not found.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.comboDeal.delete({ where: { id: comboId } });
    await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Deleted combo deal "${existing.name}"`,
        entityType: "ComboDeal",
        entityId: comboId,
      });
  });

  return { deleted: true };
}
