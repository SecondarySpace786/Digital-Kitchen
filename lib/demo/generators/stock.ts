import type { StockMovementType } from "@prisma/client";
import { requirementFor, type Combos, type RecipeRule } from "@/lib/inventory/rules";
import { round, unitFactor } from "@/lib/inventory/units";
import { money, type GeneratorContext } from "../context";
import type { IngredientRef, SupplierRef } from "./pantry";
import type { OrderRef } from "./orders";
import { staffOf } from "./setup";

const DAY = 86_400_000;
/** Older consumption is one ledger line per day, which keeps large histories quick to save. */
const ITEMISED_DAYS = 14;

interface Use {
  at: Date;
  type: StockMovementType;
  ingredientId: string;
  quantity: number;
  orderId?: string;
  reason: string;
  line?: { orderStockIndex: number };
}

interface Delivery {
  ingredient: IngredientRef;
  at: Date;
  packs: number;
}

interface Batch {
  id: string;
  remaining: number;
  unitCost: number;
}

/**
 * Plays the period back in time order: opening stock, deliveries, what orders cooked
 * and what was thrown away. Balances, batches and costs all come from that replay.
 */
export function stock(ctx: GeneratorContext) {
  const { world, rng, restaurantId, now } = ctx;
  const ingredients = ctx.shared.ingredients as IngredientRef[];
  const suppliers = ctx.shared.suppliers as SupplierRef[];
  const orders = (ctx.shared.orders ?? []) as OrderRef[];
  const keeper = staffOf(ctx, "MANAGER", "OWNER")[0];
  const userName = keeper?.name ?? "Demo";

  const recipes: RecipeRule[] = world.recipe.map((r) => ({
    menuItemId: r.menuItemId ?? null,
    variantName: "",
    modifierName: r.modifierName ?? "",
    wastagePercent: 0,
    lines: world.recipeLine.filter((l) => l.recipeId === r.id).map((l) => ({ ingredientId: l.ingredientId, quantity: Number(l.quantity) })),
  }));
  const combos: Combos = {};
  for (const part of world.comboDealItem) (combos[part.comboDealId] ??= []).push({ menuItemId: part.menuItemId, quantity: part.quantity ?? 1 });

  // What every order used or is holding.
  const uses: Use[] = [];
  const reserved = new Map<string, number>();
  for (const order of orders) {
    const held = order.status === "APPROVED";
    const cooked = ["PREPARING", "READY", "SERVED", "COMPLETED"].includes(order.status);
    if (!held && !cooked) continue;
    for (const line of order.lines) {
      const need = [...requirementFor({ ...line, menuItemId: line.menuItemId ?? null, comboDealId: line.comboDealId ?? null }, recipes, combos)];
      if (!need.length) continue;
      const orderStockIndex = world.orderStock.length;
      world.orderStock.push({
        id: ctx.id("orderstock"),
        restaurantId,
        orderId: order.id,
        orderItemId: line.id,
        state: held ? "RESERVED" : "CONSUMED",
        lines: need.map(([ingredientId, quantity]) => ({ ingredientId, quantity })),
        cost: 0,
        createdAt: order.createdAt,
      });
      for (const [ingredientId, quantity] of need) {
        if (held) reserved.set(ingredientId, round((reserved.get(ingredientId) ?? 0) + quantity));
        else uses.push({ at: new Date(Math.min(order.createdAt.getTime() + 6 * 60_000, now.getTime())), type: "CONSUMPTION", ingredientId, quantity, orderId: order.id, reason: order.orderNumber, line: { orderStockIndex } });
      }
    }
  }

  const start = now.getTime() - (ctx.days + 1) * DAY;
  // Suppliers visit at least once a month, so prices can be followed over time.
  const cycleDays = Math.min(30, Math.max(1, Math.round(ctx.days / 7)));
  const reasons = ["Expired Ingredients", "Damaged Products", "Incorrect Preparation", "Spillage", "Overproduction", "Storage Damage"];
  const deliveries: Delivery[] = [];
  const levels = new Map<string, { minimum: number; opening: number }>();

  const usesOf = new Map<string, Use[]>(ingredients.map((i) => [i.id, []]));
  for (const use of uses) usesOf.get(use.ingredientId)?.push(use);

  ingredients.forEach((ingredient) => {
    const used = usesOf.get(ingredient.id)!;
    const portion = used[0]?.quantity ?? 0;
    for (let from = start; portion && from < now.getTime(); from += 30 * DAY) {
      if (!rng.chance(0.4)) continue;
      const quantity = round(Math.max(1, portion * rng.int(1, 3)));
      const at = new Date(from + rng.next() * Math.min(30 * DAY, now.getTime() - from));
      used.push({ at, type: "WASTAGE", ingredientId: ingredient.id, quantity, reason: rng.pick(reasons) });
    }
    const total = used.reduce((sum, u) => sum + u.quantity, 0);
    const daily = total / ctx.days;
    const pack = ingredient.unitFactor === 1 ? 20 : 2 * ingredient.unitFactor;
    const minimum = Math.ceil(Math.max(pack, daily * 2));
    const safety = minimum * 3 + (reserved.get(ingredient.id) ?? 0);

    const windows: number[] = [];
    const visitDay = suppliers.findIndex((s) => s.id === ingredient.supplierId) % cycleDays;
    for (let at = start + (visitDay + 1) * DAY; at < now.getTime(); at += cycleDays * DAY) windows.push(at);
    const between = (from: number, to: number) =>
      used.filter((u) => u.at.getTime() >= from && u.at.getTime() < to).reduce((s, u) => s + u.quantity, 0);
    const first = windows[0] ?? now.getTime() + DAY;
    levels.set(ingredient.id, { minimum, opening: Math.ceil((between(0, first) + safety) / ingredient.unitFactor) * ingredient.unitFactor });
    windows.forEach((at, i) => {
      const need = between(at, windows[i + 1] ?? Infinity);
      if (need > 0) deliveries.push({ ingredient, at: new Date(at), packs: Math.ceil(need / ingredient.unitFactor) });
    });
  });

  // One purchase order per supplier per visit.
  const price = (ingredient: IngredientRef, at: Date) => money(ingredient.baseCost * ingredient.unitFactor * (1 + 0.1 * ((at.getTime() - start) / (now.getTime() - start))));
  const visits = new Map<string, Delivery[]>();
  for (const delivery of deliveries.sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const key = `${delivery.ingredient.supplierId}|${delivery.at.getTime()}`;
    visits.set(key, [...(visits.get(key) ?? []), delivery]);
  }

  const receipts: { delivery: Delivery; itemId: string; purchaseOrderId: string; unitPrice: number }[] = [];
  let poNumber = 0;
  const addPurchase = (supplierId: string, orderDate: Date, status: "RECEIVED" | "DRAFT" | "AWAITING_APPROVAL" | "APPROVED" | "ORDERED" | "CANCELLED", lines: Delivery[]) => {
    const supplier = suppliers.find((s) => s.id === supplierId)!;
    const id = ctx.id("po");
    const received = status === "RECEIVED";
    let total = 0;
    for (const line of lines) {
      const itemId = ctx.id("poitem");
      const unitPrice = price(line.ingredient, orderDate);
      total += line.packs * unitPrice;
      world.purchaseOrderItem.push({ id: itemId, purchaseOrderId: id, ingredientId: line.ingredient.id, quantity: line.packs, unit: line.ingredient.purchaseUnit, unitFactor: unitFactor(line.ingredient.purchaseUnit, line.ingredient.baseUnit), unitPrice, received: received ? line.packs : 0 });
      if (received) receipts.push({ delivery: line, itemId, purchaseOrderId: id, unitPrice });
    }
    total = money(total);
    const number = `PO-${String(++poNumber).padStart(5, "0")}`;
    const dueAt = new Date(orderDate.getTime() + supplier.termDays * DAY);
    world.purchaseOrder.push({ id, restaurantId, supplierId, number, status, total, orderDate, expectedAt: received ? orderDate : new Date(now.getTime() + 2 * DAY), dueAt, invoiceNumber: received ? `INV-${1000 + poNumber}` : null, createdBy: userName, approvedBy: ["DRAFT", "AWAITING_APPROVAL", "CANCELLED"].includes(status) ? null : userName });
    if (!received) return;
    const roll = rng.next();
    const paid = roll < 0.8 || dueAt.getTime() < now.getTime() - 20 * DAY ? total : roll < 0.9 ? money(total / 2) : 0;
    if (paid > 0) {
      world.supplierPayment.push({ id: ctx.id("supplierpay"), restaurantId, supplierId, purchaseOrderId: id, amount: paid, method: rng.pick(["Cash", "Bank Transfer", "Cheque"]), userName, paidAt: new Date(Math.min(dueAt.getTime(), now.getTime())) });
    }
  };
  for (const lines of visits.values()) addPurchase(lines[0].ingredient.supplierId, lines[0].at, "RECEIVED", lines);
  for (const status of ["DRAFT", "AWAITING_APPROVAL", "AWAITING_APPROVAL", "APPROVED", "ORDERED", "CANCELLED"] as const) {
    const ingredient = rng.pick(ingredients);
    addPurchase(ingredient.supplierId, new Date(now.getTime() - rng.int(1, 5) * DAY), status, [{ ingredient, at: now, packs: rng.int(5, 30) }]);
  }

  // Replay.
  const unused = ingredients.filter((i) => !usesOf.get(i.id)!.length && !reserved.has(i.id));
  const stocktakeLines: object[] = [];
  ingredients.forEach((ingredient, index) => {
    const { minimum, opening } = levels.get(ingredient.id)!;
    const batches: Batch[] = [];
    let onHand = 0;
    let average = 0;
    const move = (type: StockMovementType, quantity: number, at: Date, unitCost: number, reason: string, extra: { orderId?: string; batchId?: string; purchaseOrderId?: string } = {}) => {
      onHand = round(onHand + quantity);
      world.stockMovement.push({ id: ctx.id("movement"), restaurantId, ingredientId: ingredient.id, type, quantity, balanceAfter: onHand, unitCost: round(unitCost, 4), cost: money(Math.abs(quantity) * unitCost), reason, createdAt: at, userName: extra.orderId ? null : userName, locationId: ingredient.locationId, ...extra });
    };
    const receive = (type: StockMovementType, quantity: number, at: Date, unitCost: number, reason: string, extra: { purchaseOrderId?: string; itemId?: string; expiresAt?: Date } = {}) => {
      average = onHand + quantity > 0 ? (onHand * average + quantity * unitCost) / (onHand + quantity) : unitCost;
      const id = ctx.id("batch");
      batches.push({ id, remaining: quantity, unitCost });
      world.ingredientBatch.push({ id, restaurantId, ingredientId: ingredient.id, locationId: ingredient.locationId, supplierId: ingredient.supplierId, purchaseItemId: extra.itemId, batchNumber: `B${index + 1}-${batches.length}`, received: quantity, remaining: quantity, unitCost: round(unitCost, 4), receivedAt: at, expiresAt: extra.expiresAt ?? new Date(now.getTime() + rng.int(20, 180) * DAY) });
      move(type, quantity, at, unitCost, reason, { batchId: id, purchaseOrderId: extra.purchaseOrderId });
    };
    /** Takes from the oldest batch first and returns what it cost. */
    const take = (quantity: number) => {
      let left = quantity;
      let cost = 0;
      for (const batch of batches) {
        const used = Math.min(batch.remaining, left);
        batch.remaining = round(batch.remaining - used);
        cost += used * batch.unitCost;
        left = round(left - used);
        if (left <= 0) break;
      }
      return cost;
    };

    receive("OPENING", opening, new Date(start), ingredient.baseCost, "Opening stock");
    const events = [
      ...receipts.filter((r) => r.delivery.ingredient.id === ingredient.id).map((r) => ({ at: r.delivery.at, receipt: r, use: null })),
      ...usesOf.get(ingredient.id)!.map((u) => ({ at: u.at, receipt: null, use: u })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime() || (a.receipt ? -1 : 1));

    const daily = { quantity: 0, cost: 0, at: now };
    const flush = () => {
      if (!daily.quantity) return;
      move("CONSUMPTION", -daily.quantity, daily.at, daily.cost / daily.quantity, "Daily consumption");
      daily.quantity = daily.cost = 0;
    };
    const dayOf = (date: Date) => Math.floor(date.getTime() / DAY);

    for (const { at, receipt, use } of events) {
      const summarised = use?.type === "CONSUMPTION" && now.getTime() - at.getTime() > ITEMISED_DAYS * DAY;
      if (!summarised || dayOf(at) !== dayOf(daily.at)) flush();
      if (receipt) {
        receive("PURCHASE", receipt.delivery.packs * ingredient.unitFactor, at, receipt.unitPrice / ingredient.unitFactor, "Goods received", { purchaseOrderId: receipt.purchaseOrderId, itemId: receipt.itemId });
        continue;
      }
      const cost = take(use!.quantity);
      if (summarised) Object.assign(daily, { quantity: round(daily.quantity + use!.quantity), cost: daily.cost + cost, at });
      else move(use!.type, -use!.quantity, at, cost / use!.quantity, use!.reason, { orderId: use!.orderId });
      if (use!.line) {
        const record = world.orderStock[use!.line.orderStockIndex];
        record.cost = money(Number(record.cost) + cost);
      }
      if (use!.type === "WASTAGE") {
        world.wastage.push({ id: ctx.id("wastage"), restaurantId, ingredientId: ingredient.id, quantity: use!.quantity, cost: money(cost), reason: use!.reason, userName, createdAt: at });
      }
    }

    flush();

    // Deliberate stock situations for testing.
    const correct = (target: number, reason: string) => {
      const change = round(target - onHand);
      if (change >= 0) return;
      take(-change);
      move("CORRECTION", change, new Date(now.getTime() - 3 * 3_600_000), average, reason);
      world.stockAdjustment.push({ id: ctx.id("adjustment"), restaurantId, ingredientId: ingredient.id, quantity: change, type: "CORRECTION", reason, status: "APPROVED", requestedBy: userName, decidedBy: userName, createdAt: new Date(now.getTime() - 3 * 3_600_000), decidedAt: new Date(now.getTime() - 2 * 3_600_000) });
    };
    const hold = reserved.get(ingredient.id) ?? 0;
    const unusedIndex = unused.indexOf(ingredient);
    if (unusedIndex === 0 || unusedIndex === 1) correct(0, "Sold out at the weekly count");
    else if (index % 13 === 5) correct(round(hold + minimum * 0.6), "Weekly count");

    const newest = world.ingredientBatch.filter((b) => b.ingredientId === ingredient.id).filter((b) => (batches.find((x) => x.id === b.id)?.remaining ?? 0) > 0);
    if (index % 11 === 3 && newest.length) newest[newest.length - 1].expiresAt = new Date(now.getTime() + rng.int(1, 5) * DAY);
    if (unusedIndex === 2 || unusedIndex === 3) receive("STOCK_IN", ingredient.unitFactor * 3, new Date(now.getTime() - 40 * DAY), ingredient.baseCost, "Found in cold room", { expiresAt: new Date(now.getTime() - rng.int(1, 6) * DAY) });
    if (unusedIndex === 4) receive("STOCK_IN", opening * 10, new Date(now.getTime() - DAY), ingredient.baseCost, "Bulk buy (overstock)");

    for (const batch of batches) world.ingredientBatch.find((b) => b.id === batch.id)!.remaining = batch.remaining;
    const row = world.ingredient.find((i) => i.id === ingredient.id)!;
    Object.assign(row, { averageCost: round(average, 4), reserved: hold, minimumStock: minimum, reorderLevel: minimum * 2, maximumStock: Math.max(opening, minimum * 8), reorderQuantity: minimum * 4 });
    if (index < 12) stocktakeLines.push({ ingredientId: ingredient.id, name: ingredient.name, baseUnit: ingredient.baseUnit, unitCost: round(average, 4), expected: onHand, counted: onHand, note: "" });
  });

  const counted = new Date(now.getTime() - 7 * DAY);
  world.stocktake.push(
    { id: ctx.id("stocktake"), restaurantId, scope: "Weekly count", status: "APPROVED", lines: stocktakeLines, startedBy: userName, decidedBy: userName, createdAt: counted, submittedAt: counted, decidedAt: counted },
    { id: ctx.id("stocktake"), restaurantId, scope: "Today's count", status: "PENDING", lines: stocktakeLines.map((l) => ({ ...l, counted: null })), startedBy: userName, createdAt: now }
  );
}
