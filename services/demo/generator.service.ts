import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type {
  BookingStatus,
  DeliveryStatus,
  OrderItemStatus,
  OrderPriority,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  PurchaseStatus,
  TableStatus,
  UserRole,
} from "@prisma/client";
import {
  DEMO_EMAIL_DOMAIN,
  DEMO_RESTAURANT_NAME,
  DEMO_RESTAURANT_SLUG,
  isDemoRestaurantSlug,
} from "@/lib/demo/config";
import { SeededRandom } from "@/lib/demo/prng";
import { AppError, ForbiddenError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type {
  DemoGenerationOptions,
  DemoGenerationSummary,
  DemoModuleReport,
} from "@/services/demo/registry";
import {
  DEMO_ADDRESSES,
  DEMO_DISH_SEEDS,
  DEMO_INGREDIENTS,
  DEMO_INVENTORY_CATEGORIES,
  DEMO_KITCHEN_STATIONS,
  DEMO_MENU_CATEGORIES,
  DEMO_REVIEWS,
  DEMO_STORAGE_LOCATIONS,
  DEMO_SUPPLIERS,
  DEMO_ZONES,
  FIRST_NAMES,
  LAST_NAMES,
} from "@/services/demo/seed-data";

function assertSafeDemoSlug(slug: string) {
  if (!isDemoRestaurantSlug(slug)) {
    throw new ForbiddenError(
      "SAFETY BLOCK: Demo generator & reset operations are strictly limited to the isolated demo workspace."
    );
  }
}

export async function findDemoWorkspace() {
  return prisma.restaurant.findUnique({
    where: { slug: DEMO_RESTAURANT_SLUG },
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      timezone: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function ensureDemoWorkspace() {
  const existing = await findDemoWorkspace();
  if (existing) return existing;

  const restaurant = await prisma.restaurant.create({
    data: {
      name: DEMO_RESTAURANT_NAME,
      slug: DEMO_RESTAURANT_SLUG,
      description:
        "Isolated TableOS sandbox restaurant for full-stack testing, live simulation, and role-based verification.",
      phone: "+923000000100",
      email: `info${DEMO_EMAIL_DOMAIN}`,
      address: "Demo Avenue, Model Town, Gujrat, Pakistan",
      currency: "PKR",
      timezone: "Asia/Karachi",
      openingTime: "08:00",
      closingTime: "01:00",
      openingDays: "Mon - Sun",
      wifiSsid: "DigitalRestaurant-Guest",
      wifiPassword: "DemoWifi2026",
      taxRate: 5,
      taxLabel: "GST (Demo)",
      serviceChargeRate: 2.5,
      receiptFooterNote: "DEMO MODE — Synthetic receipt for testing only.",
      showWifiOnBill: true,
      onlineBookingEnabled: true,
      waitlistEnabled: true,
      maxBookingPartySize: 16,
      aiAssistantEnabled: true,
      aiMenuEnabled: true,
      acceptedPaymentMethods: [
        "CASH",
        "CARD",
        "EASYPAISA",
        "JAZZCASH",
        "BANK_TRANSFER",
      ],
      publicReviewsEnabled: true,
      reviewsPerPage: 12,
      subscriptionTier: "ENTERPRISE",
      subscriptionStatus: "ACTIVE",
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      timezone: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  await prisma.deliverySettings.upsert({
    where: { restaurantId: restaurant.id },
    update: {},
    create: {
      restaurantId: restaurant.id,
      isEnabled: true,
      defaultFee: 150,
      freeDeliveryThreshold: 2500,
      minOrderAmount: 400,
      estimatedMinutes: 35,
      availableHours: "11:00 AM - 12:30 AM",
      areaFees: [
        { area: "Model Town", fee: 100 },
        { area: "Shadman Colony", fee: 150 },
        { area: "Gulberg", fee: 200 },
        { area: "Defence", fee: 250 },
      ],
      paymentOptions: ["CASH", "CARD", "EASYPAISA", "JAZZCASH"],
    },
  });

  await prisma.inventorySettings.upsert({
    where: { restaurantId: restaurant.id },
    update: {},
    create: {
      restaurantId: restaurant.id,
      expiryWarningDays: 7,
    },
  });

  return restaurant;
}

export async function getDemoWorkspaceStatus() {
  const demo = await findDemoWorkspace();
  if (!demo) {
    return {
      exists: false,
      workspace: null,
      counts: null,
      totalRecords: 0,
    };
  }

  const [
    stations,
    tables,
    staff,
    categories,
    menuItems,
    combos,
    customers,
    orders,
    payments,
    reservations,
    riders,
    deliveries,
    reviews,
    ingredients,
    suppliers,
    purchaseOrders,
    activityLogs,
  ] = await Promise.all([
    prisma.kitchenStation.count({ where: { restaurantId: demo.id } }),
    prisma.table.count({ where: { restaurantId: demo.id } }),
    prisma.user.count({ where: { restaurantId: demo.id } }),
    prisma.menuCategory.count({ where: { restaurantId: demo.id } }),
    prisma.menuItem.count({ where: { restaurantId: demo.id } }),
    prisma.comboDeal.count({ where: { restaurantId: demo.id } }),
    prisma.customer.count({ where: { restaurantId: demo.id } }),
    prisma.order.count({ where: { restaurantId: demo.id } }),
    prisma.payment.count({ where: { restaurantId: demo.id } }),
    prisma.tableBooking.count({ where: { restaurantId: demo.id } }),
    prisma.deliveryRider.count({ where: { restaurantId: demo.id } }),
    prisma.delivery.count({ where: { restaurantId: demo.id } }),
    prisma.review.count({ where: { restaurantId: demo.id } }),
    prisma.ingredient.count({ where: { restaurantId: demo.id } }),
    prisma.supplier.count({ where: { restaurantId: demo.id } }),
    prisma.purchaseOrder.count({ where: { restaurantId: demo.id } }),
    prisma.staffActivityLog.count({ where: { restaurantId: demo.id } }),
  ]);

  const counts = {
    stations,
    tables,
    staff,
    categories,
    menuItems,
    combos,
    customers,
    orders,
    payments,
    reservations,
    riders,
    deliveries,
    reviews,
    ingredients,
    suppliers,
    purchaseOrders,
    activityLogs,
  };

  const totalRecords = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return {
    exists: true,
    workspace: demo,
    counts,
    totalRecords,
  };
}

/**
 * Strictly wipes data inside the isolated DEMO restaurant workspace only.
 * Never touches real restaurants.
 */
export async function resetDemoWorkspace() {
  const demo = await findDemoWorkspace();
  if (!demo) {
    return { reset: false, message: "Demo workspace does not exist yet." };
  }
  assertSafeDemoSlug(demo.slug);

  const rid = demo.id;
  await prisma.$transaction(async (tx) => {
    await tx.deliveryMessage.deleteMany({
      where: { delivery: { restaurantId: rid } },
    });
    await tx.deliveryStatusHistory.deleteMany({
      where: { delivery: { restaurantId: rid } },
    });
    await tx.delivery.deleteMany({ where: { restaurantId: rid } });
    await tx.deliveryRider.deleteMany({ where: { restaurantId: rid } });

    await tx.digitalReceipt.deleteMany({ where: { restaurantId: rid } });
    await tx.payment.deleteMany({ where: { restaurantId: rid } });
    await tx.orderStock.deleteMany({ where: { restaurantId: rid } });
    await tx.orderItem.deleteMany({ where: { order: { restaurantId: rid } } });
    await tx.order.deleteMany({ where: { restaurantId: rid } });

    await tx.serviceRequest.deleteMany({ where: { restaurantId: rid } });
    await tx.diningSession.deleteMany({ where: { restaurantId: rid } });
    await tx.tableBooking.deleteMany({ where: { restaurantId: rid } });
    await tx.review.deleteMany({ where: { restaurantId: rid } });
    await tx.loyaltyTransaction.deleteMany({ where: { restaurantId: rid } });
    await tx.customer.deleteMany({ where: { restaurantId: rid } });
    await tx.gameSession.deleteMany({ where: { restaurantId: rid } });

    await tx.wastage.deleteMany({ where: { restaurantId: rid } });
    await tx.stocktake.deleteMany({ where: { restaurantId: rid } });
    await tx.stockAdjustment.deleteMany({ where: { restaurantId: rid } });
    await tx.stockMovement.deleteMany({ where: { restaurantId: rid } });
    await tx.ingredientBatch.deleteMany({ where: { restaurantId: rid } });
    await tx.recipeLine.deleteMany({ where: { recipe: { restaurantId: rid } } });
    await tx.recipe.deleteMany({ where: { restaurantId: rid } });
    await tx.purchaseOrderItem.deleteMany({
      where: { purchaseOrder: { restaurantId: rid } },
    });
    await tx.supplierPayment.deleteMany({ where: { restaurantId: rid } });
    await tx.purchaseOrder.deleteMany({ where: { restaurantId: rid } });
    await tx.ingredient.deleteMany({ where: { restaurantId: rid } });
    await tx.supplier.deleteMany({ where: { restaurantId: rid } });
    await tx.storageLocation.deleteMany({ where: { restaurantId: rid } });
    await tx.inventoryCategory.deleteMany({ where: { restaurantId: rid } });

    await tx.comboDealItem.deleteMany({
      where: { comboDeal: { restaurantId: rid } },
    });
    await tx.comboDeal.deleteMany({ where: { restaurantId: rid } });
    await tx.menuItemVariant.deleteMany({
      where: { menuItem: { restaurantId: rid } },
    });
    await tx.menuItemModifier.deleteMany({
      where: { menuItem: { restaurantId: rid } },
    });
    await tx.menuItem.deleteMany({ where: { restaurantId: rid } });
    await tx.menuCategory.deleteMany({ where: { restaurantId: rid } });

    await tx.table.deleteMany({ where: { restaurantId: rid } });
    await tx.staffActivityLog.deleteMany({ where: { restaurantId: rid } });
    await tx.staffShift.deleteMany({ where: { restaurantId: rid } });
    await tx.loginSession.deleteMany({
      where: { user: { restaurantId: rid } },
    });
    await tx.user.deleteMany({ where: { restaurantId: rid } });
    await tx.customRole.deleteMany({ where: { restaurantId: rid } });
    await tx.kitchenStation.deleteMany({ where: { restaurantId: rid } });
  });

  return { reset: true, restaurantId: rid, slug: demo.slug };
}

export async function generateDemoData(
  options: DemoGenerationOptions
): Promise<DemoGenerationSummary> {
  const startedAt = Date.now();
  const rng = new SeededRandom(options.seed || "tableos-demo");
  const demo = await ensureDemoWorkspace();
  assertSafeDemoSlug(demo.slug);
  const rid = demo.id;
  const enabled = new Set(options.modules);
  const reports: DemoModuleReport[] = [];

  const runModule = async (
    module: DemoModuleReport["module"],
    fn: () => Promise<number>
  ) => {
    if (!enabled.has(module)) {
      reports.push({ module, created: 0, durationMs: 0, status: "skipped" });
      return;
    }
    const t0 = Date.now();
    try {
      const created = await fn();
      reports.push({
        module,
        created,
        durationMs: Date.now() - t0,
        status: "ok",
      });
    } catch (error) {
      console.error(`[DEMO_GEN_${module.toUpperCase()}]`, error);
      reports.push({
        module,
        created: 0,
        durationMs: Date.now() - t0,
        status: "error",
        message: error instanceof Error ? error.message : "Generation failed",
      });
    }
  };

  // 1. Kitchen Stations
  let stations = await prisma.kitchenStation.findMany({ where: { restaurantId: rid } });
  await runModule("stations", async () => {
    if (stations.length > 0) return 0;
    await prisma.kitchenStation.createMany({
      data: DEMO_KITCHEN_STATIONS.map((s, idx) => ({
        restaurantId: rid,
        name: s.name,
        code: s.code,
        color: s.color,
        sortOrder: idx,
        isActive: true,
      })),
      skipDuplicates: true,
    });
    stations = await prisma.kitchenStation.findMany({ where: { restaurantId: rid } });
    return stations.length;
  });

  // 2. Staff & Roles
  let staff = await prisma.user.findMany({ where: { restaurantId: rid } });
  await runModule("staff", async () => {
    const existingCount = staff.length;
    const target = Math.max(0, options.counts.staff - existingCount);
    if (target === 0) return 0;

    const demoPinHash = await bcrypt.hash("246810", 8);
    const roleCycle: UserRole[] = [
      "MANAGER",
      "WAITER",
      "WAITER",
      "WAITER",
      "KITCHEN",
      "KITCHEN",
      "CASHIER",
      "RIDER",
      "RECEPTIONIST",
      "CLEANING",
    ];
    const data: Prisma.UserCreateManyInput[] = [];
    for (let i = 0; i < target; i++) {
      const idx = existingCount + i + 1;
      const role = i === 0 && existingCount === 0 ? "MANAGER" : roleCycle[i % roleCycle.length];
      const fname = rng.pick(FIRST_NAMES);
      const lname = rng.pick(LAST_NAMES);
      const suffix = crypto.randomBytes(3).toString("hex");
      data.push({
        restaurantId: rid,
        name: `${fname} ${lname}`,
        email: `demo.${role.toLowerCase()}.${idx}.${suffix}${DEMO_EMAIL_DOMAIN}`,
        employeeCode: `DEMO-${String(idx).padStart(3, "0")}`,
        passwordHash: demoPinHash,
        pinHash: demoPinHash,
        role,
        phone: `+92300000${String(1000 + idx).slice(-4)}`,
        assignedStationId:
          role === "KITCHEN" && stations.length > 0
            ? stations[i % stations.length].id
            : null,
        assignedZone: rng.pick(DEMO_ZONES),
        isActive: true,
        joinedAt: rng.restaurantTimestamp(Math.max(30, options.days)),
        lastLoginAt: rng.restaurantTimestamp(7),
      });
    }
    await prisma.user.createMany({ data, skipDuplicates: true });
    staff = await prisma.user.findMany({ where: { restaurantId: rid } });

    // Create sample shifts for first 12 staff
    const shiftUsers = staff.slice(0, 12);
    await prisma.staffShift.createMany({
      data: shiftUsers.map((u, idx) => {
        const clockIn = new Date(Date.now() - rng.int(45, 240) * 60_000);
        const closed = idx % 3 === 0;
        const clockOut = closed ? new Date(clockIn.getTime() + rng.int(180, 420) * 60_000) : null;
        return {
          restaurantId: rid,
          userId: u.id,
          clockInAt: clockIn,
          clockOutAt: clockOut,
          totalMinutes: clockOut
            ? Math.round((clockOut.getTime() - clockIn.getTime()) / 60_000)
            : null,
        };
      }),
    });
    return target;
  });

  // 3. Dining Tables across 6 zones
  let tables = await prisma.table.findMany({ where: { restaurantId: rid } });
  await runModule("tables", async () => {
    const existingCount = tables.length;
    const target = Math.max(0, options.counts.tables - existingCount);
    if (target === 0) return 0;

    const waiters = staff.filter((s) => s.role === "WAITER");
    const statuses: Array<{ value: TableStatus; weight: number }> = [
      { value: "AVAILABLE", weight: 45 },
      { value: "OCCUPIED", weight: 30 },
      { value: "RESERVED", weight: 15 },
      { value: "NEEDS_CLEANING", weight: 10 },
    ];

    const data: Prisma.TableCreateManyInput[] = [];
    for (let i = 0; i < target; i++) {
      const idx = existingCount + i + 1;
      const zone = DEMO_ZONES[i % DEMO_ZONES.length];
      const prefix = zone === "VIP Area" ? "VIP" : zone === "Rooftop" ? "RT" : "T";
      const col = i % 6;
      const row = Math.floor(i / 6);
      data.push({
        restaurantId: rid,
        number: `${prefix}-${String(idx).padStart(2, "0")}`,
        name: `${zone} Table ${idx}`,
        capacity: rng.pick([2, 4, 4, 6, 8, 10]),
        zone,
        shape: rng.pick(["ROUND", "SQUARE", "RECT"]),
        posX: 80 + col * 140,
        posY: 80 + row * 120,
        status: rng.weightedPick(statuses),
        assignedWaiterId:
          waiters.length > 0 ? waiters[i % waiters.length].id : null,
        qrCodeToken: `demo-qr-${idx}-${crypto.randomBytes(4).toString("hex")}`,
        isActive: true,
      });
    }
    await prisma.table.createMany({ data, skipDuplicates: true });
    tables = await prisma.table.findMany({ where: { restaurantId: rid } });
    return target;
  });

  // 4. Menu Categories, Dishes & Combo Deals
  let menuItems = await prisma.menuItem.findMany({ where: { restaurantId: rid } });
  await runModule("menu", async () => {
    await prisma.menuCategory.createMany({
      data: DEMO_MENU_CATEGORIES.map((name, idx) => ({
        restaurantId: rid,
        name,
        sortOrder: idx,
        isActive: true,
      })),
      skipDuplicates: true,
    });
    const cats = await prisma.menuCategory.findMany({ where: { restaurantId: rid } });
    const catByName = new Map(cats.map((c) => [c.name, c.id]));
    const stByCode = new Map(stations.map((s) => [s.code, s.id]));

    const existingCount = menuItems.length;
    const target = Math.max(0, options.counts.menuItems - existingCount);
    let created = 0;

    for (let i = 0; i < target; i++) {
      const seed = DEMO_DISH_SEEDS[i % DEMO_DISH_SEEDS.length];
      const suffix = i >= DEMO_DISH_SEEDS.length ? ` #${Math.floor(i / DEMO_DISH_SEEDS.length) + 1}` : "";
      const categoryId = catByName.get(seed.category) ?? cats[0]?.id;
      if (!categoryId) break;
      await prisma.menuItem.create({
        data: {
          restaurantId: rid,
          categoryId,
          kitchenStationId: stByCode.get(seed.stationCode) ?? null,
          name: `${seed.name}${suffix}`,
          description: seed.description,
          basePrice: seed.price,
          spiceLevel: seed.spice,
          prepTimeMinutes: seed.prepMinutes,
          isAvailable: rng.chance(0.95),
          isFeatured: Boolean(seed.isFeatured),
          sortOrder: existingCount + i,
        },
      });
      created++;
    }

    menuItems = await prisma.menuItem.findMany({ where: { restaurantId: rid } });

    // Ensure at least 15 combo deals exist
    const existingCombos = await prisma.comboDeal.count({ where: { restaurantId: rid } });
    if (existingCombos < 15 && menuItems.length >= 4) {
      const comboCount = 15 - existingCombos;
      for (let i = 0; i < comboCount; i++) {
        const picked = rng.pickMany(menuItems, 2);
        const originalPrice = Math.round(
          picked.reduce((s, m) => s + Number(m.basePrice), 0)
        );
        const comboPrice = Math.round(originalPrice * 0.85);
        await prisma.comboDeal.create({
          data: {
            restaurantId: rid,
            name: `Demo Value Combo ${existingCombos + i + 1}`,
            description: picked.map((m) => m.name).join(" + "),
            originalPrice,
            comboPrice,
            isActive: true,
            items: {
              create: picked.map((m) => ({
                menuItemId: m.id,
                quantity: 1,
              })),
            },
          },
        });
      }
    }

    return created;
  });

  // 5. Customers & Loyalty
  let customers = await prisma.customer.findMany({ where: { restaurantId: rid } });
  await runModule("customers", async () => {
    const existingCount = customers.length;
    const target = Math.max(0, options.counts.customers - existingCount);
    if (target === 0) return 0;

    const data: Prisma.CustomerCreateManyInput[] = [];
    for (let i = 0; i < target; i++) {
      const idx = existingCount + i + 1;
      const fname = rng.pick(FIRST_NAMES);
      const lname = rng.pick(LAST_NAMES);
      const dormant = rng.chance(0.2);
      data.push({
        restaurantId: rid,
        name: `${fname} ${lname}`,
        email: `cust.${idx}.${crypto.randomBytes(2).toString("hex")}${DEMO_EMAIL_DOMAIN}`,
        phone: `+92301000${String(1000 + idx).slice(-4)}`,
        loyaltyPoints: rng.int(0, 650),
        totalVisits: rng.int(1, 28),
        createdAt: rng.restaurantTimestamp(dormant ? 120 : 30),
      });
    }
    await prisma.customer.createMany({ data, skipDuplicates: true });
    customers = await prisma.customer.findMany({ where: { restaurantId: rid } });
    return target;
  });

  // 6. Orders, Payments & Receipts
  const generatedOrders: Array<{
    id: string;
    orderNumber: string;
    totalAmount: number;
    customerName: string;
    customerPhone: string;
    createdAt: Date;
    status: OrderStatus;
    paymentMethod: PaymentMethod;
  }> = [];

  await runModule("orders", async () => {
    if (menuItems.length === 0) return 0;
    const existingOrders = await prisma.order.count({ where: { restaurantId: rid } });
    const target = Math.max(0, options.counts.orders);
    if (target === 0) return 0;

    const orderStatuses: Array<{ value: OrderStatus; weight: number }> = [
      { value: "COMPLETED", weight: 62 },
      { value: "SERVED", weight: 10 },
      { value: "READY", weight: 5 },
      { value: "PREPARING", weight: 7 },
      { value: "APPROVED", weight: 5 },
      { value: "PENDING_APPROVAL", weight: 5 },
      { value: "CANCELLED", weight: 6 },
    ];
    const priorities: OrderPriority[] = ["NORMAL", "NORMAL", "NORMAL", "HIGH", "RUSH"];
    const methods: PaymentMethod[] = ["CASH", "CASH", "CARD", "EASYPAISA", "JAZZCASH", "BANK_TRANSFER"];

    let created = 0;
    const batchSize = 25;
    for (let start = 0; start < target; start += batchSize) {
      const end = Math.min(target, start + batchSize);
      await Promise.all(
        Array.from({ length: end - start }).map(async (_, offset) => {
          const seq = existingOrders + start + offset + 1;
          const createdAt = rng.restaurantTimestamp(options.days);
          const status = rng.weightedPick(orderStatuses);
          const orderType = rng.weightedPick([
            { value: "DINE_IN" as const, weight: 62 },
            { value: "TAKEAWAY" as const, weight: 20 },
            { value: "DELIVERY" as const, weight: 18 },
          ]);
          const table = orderType === "DINE_IN" && tables.length > 0 ? rng.pick(tables) : null;
          const customer = customers.length > 0 ? rng.pick(customers) : null;
          const pickedItems = rng.pickMany(menuItems, rng.int(1, 4));
          const itemsData = pickedItems.map((m) => {
            const qty = rng.int(1, 3);
            const itemStatus: OrderItemStatus =
              status === "COMPLETED" || status === "SERVED"
                ? "SERVED"
                : status === "READY"
                  ? "READY"
                  : status === "PREPARING"
                    ? "PREPARING"
                    : "PENDING";
            return {
              menuItemId: m.id,
              kitchenStationId: m.kitchenStationId,
              nameSnapshot: m.name,
              unitPrice: m.basePrice,
              quantity: qty,
              status: itemStatus,
            };
          });

          const subtotal = itemsData.reduce(
            (sum, i) => sum + Number(i.unitPrice) * i.quantity,
            0
          );
          const taxAmount = Number((subtotal * 0.05).toFixed(2));
          const serviceCharge = orderType === "DINE_IN" ? Number((subtotal * 0.025).toFixed(2)) : 0;
          const discountAmount = rng.chance(0.15) ? Number((subtotal * 0.1).toFixed(2)) : 0;
          const totalAmount = Math.max(
            0,
            Number((subtotal + taxAmount + serviceCharge - discountAmount).toFixed(2))
          );

          const orderNumber = `DM-${String(seq).padStart(5, "0")}`;
          const order = await prisma.order.create({
            data: {
              restaurantId: rid,
              tableId: table?.id ?? null,
              orderNumber,
              orderType,
              status,
              priority: rng.pick(priorities),
              subtotal,
              taxAmount,
              serviceCharge,
              discountAmount,
              totalAmount,
              customerId: customer?.id ?? null,
              guestName: customer?.name ?? "Walk-in Guest",
              guestEmail: customer?.email ?? null,
              createdAt,
              completedAt:
                status === "COMPLETED"
                  ? new Date(createdAt.getTime() + rng.int(20, 65) * 60_000)
                  : null,
              items: { create: itemsData },
            },
            select: { id: true },
          });

          generatedOrders.push({
            id: order.id,
            orderNumber,
            totalAmount,
            customerName: customer?.name ?? "Walk-in Guest",
            customerPhone: customer?.phone ?? "+923000000999",
            createdAt,
            status,
            paymentMethod: rng.pick(methods),
          });
          created++;
        })
      );
    }

    return created;
  });

  // 7. Payments
  await runModule("payments", async () => {
    const payable = generatedOrders.filter(
      (o) => o.status === "COMPLETED" || o.status === "SERVED"
    );
    if (payable.length === 0) return 0;

    const paymentRows: Prisma.PaymentCreateManyInput[] = payable.map((o) => {
      const tip = rng.chance(0.25) ? rng.int(50, 300) : 0;
      const status: PaymentStatus = rng.chance(0.03)
        ? "REFUNDED"
        : rng.chance(0.02)
          ? "FAILED"
          : "SUCCEEDED";
      return {
        restaurantId: rid,
        orderId: o.id,
        method: o.paymentMethod,
        status,
        amount: o.totalAmount,
        tipAmount: tip,
        totalPaid: Number((o.totalAmount + tip).toFixed(2)),
        createdAt: o.createdAt,
      };
    });

    await prisma.payment.createMany({ data: paymentRows });
    return paymentRows.length;
  });

  // 8. Reservations & Waitlist
  await runModule("reservations", async () => {
    const existing = await prisma.tableBooking.count({ where: { restaurantId: rid } });
    const target = Math.max(0, options.counts.reservations - existing);
    if (target === 0) return 0;

    const statuses: BookingStatus[] = [
      "CONFIRMED",
      "CONFIRMED",
      "WAITING",
      "READY",
      "SEATED",
      "CANCELLED",
    ];
    const rows: Prisma.TableBookingCreateManyInput[] = [];
    for (let i = 0; i < target; i++) {
      const customer = customers.length > 0 ? rng.pick(customers) : null;
      const table = tables.length > 0 ? rng.pick(tables) : null;
      const isWaitlist = i < 15;
      rows.push({
        restaurantId: rid,
        type: isWaitlist ? "WAITLIST" : "RESERVATION",
        status: isWaitlist ? "WAITING" : rng.pick(statuses),
        guestName: customer?.name ?? `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
        guestPhone: customer?.phone ?? `+92302000${String(1000 + i).slice(-4)}`,
        guestEmail: customer?.email ?? null,
        partySize: rng.int(2, 10),
        tableNumber: table?.number ?? null,
        reservedFor: isWaitlist
          ? null
          : new Date(Date.now() + rng.int(-24, 96) * 3600_000),
        notes: rng.chance(0.35)
          ? rng.pick(["Birthday dinner", "Family gathering", "Window seat", "VIP table"])
          : null,
      });
    }
    await prisma.tableBooking.createMany({ data: rows });
    return rows.length;
  });

  // 9. Delivery Riders & Deliveries
  await runModule("delivery", async () => {
    let riders = await prisma.deliveryRider.findMany({ where: { restaurantId: rid } });
    if (riders.length === 0) {
      await prisma.deliveryRider.createMany({
        data: Array.from({ length: 6 }).map((_, idx) => ({
          restaurantId: rid,
          riderCode: `DR-${String(idx + 1).padStart(2, "0")}`,
          name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
          phone: `+92303000${String(1000 + idx).slice(-4)}`,
          vehicleType: "Motorcycle",
          availability: idx % 3 === 0 ? "BUSY" : "AVAILABLE",
          isActive: true,
        })),
        skipDuplicates: true,
      });
      riders = await prisma.deliveryRider.findMany({ where: { restaurantId: rid } });
    }

    const deliveryOrders = generatedOrders.slice(0, options.counts.deliveries);
    const statuses: DeliveryStatus[] = [
      "DELIVERED",
      "DELIVERED",
      "DELIVERED",
      "ON_THE_WAY",
      "PICKED_UP",
      "ASSIGNED",
      "PENDING",
      "FAILED",
      "CANCELLED",
    ];
    let created = 0;
    for (const o of deliveryOrders) {
      const exists = await prisma.delivery.findUnique({ where: { orderId: o.id } });
      if (exists) continue;
      const rider = riders.length > 0 ? rng.pick(riders) : null;
      const status = rng.pick(statuses);
      await prisma.delivery.create({
        data: {
          restaurantId: rid,
          orderId: o.id,
          riderId: status === "PENDING" ? null : rider?.id ?? null,
          deliveryCode: `DL-${o.orderNumber}`,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          deliveryAddress: rng.pick(DEMO_ADDRESSES),
          orderAmount: o.totalAmount,
          deliveryFee: rng.pick([100, 150, 200]),
          paymentMethod: o.paymentMethod,
          paymentStatus: status === "DELIVERED" ? "SUCCEEDED" : "PENDING",
          status,
          estimatedMinutes: rng.int(25, 50),
          actualDeliveryAt:
            status === "DELIVERED"
              ? new Date(o.createdAt.getTime() + rng.int(25, 55) * 60_000)
              : null,
          createdAt: o.createdAt,
        },
      });
      created++;
    }
    return created;
  });

  // 10. Reviews (English, Urdu, Roman Urdu)
  await runModule("reviews", async () => {
    const existing = await prisma.review.count({ where: { restaurantId: rid } });
    const target = Math.max(0, options.counts.reviews - existing);
    if (target === 0) return 0;

    const rows: Prisma.ReviewCreateManyInput[] = [];
    for (let i = 0; i < target; i++) {
      const rating = rng.weightedPick([
        { value: 5, weight: 46 },
        { value: 4, weight: 28 },
        { value: 3, weight: 14 },
        { value: 2, weight: 7 },
        { value: 1, weight: 5 },
      ]);
      const comment =
        rating >= 4
          ? rng.pick(DEMO_REVIEWS.positive)
          : rating === 3
            ? rng.pick(DEMO_REVIEWS.neutral)
            : rng.pick(DEMO_REVIEWS.negative);
      const customer = customers.length > 0 ? rng.pick(customers) : null;
      rows.push({
        restaurantId: rid,
        customerId: customer?.id ?? null,
        rating,
        comment,
        createdAt: rng.restaurantTimestamp(options.days),
      });
    }
    await prisma.review.createMany({ data: rows });
    return rows.length;
  });

  // 11. Smart Inventory & Suppliers (Phase 02)
  await runModule("inventory", async () => {
    await prisma.inventoryCategory.createMany({
      data: DEMO_INVENTORY_CATEGORIES.map((name, idx) => ({
        restaurantId: rid,
        name,
        sortOrder: idx,
      })),
      skipDuplicates: true,
    });
    await prisma.storageLocation.createMany({
      data: DEMO_STORAGE_LOCATIONS.map((name) => ({
        restaurantId: rid,
        name,
      })),
      skipDuplicates: true,
    });
    await prisma.supplier.createMany({
      data: DEMO_SUPPLIERS.slice(0, options.counts.suppliers).map((name, idx) => ({
        restaurantId: rid,
        name,
        contactName: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
        phone: `+92304000${String(1000 + idx).slice(-4)}`,
        email: `supplier.${idx + 1}${DEMO_EMAIL_DOMAIN}`,
        isActive: true,
      })),
      skipDuplicates: true,
    });

    const [invCats, locations, suppliers] = await Promise.all([
      prisma.inventoryCategory.findMany({ where: { restaurantId: rid } }),
      prisma.storageLocation.findMany({ where: { restaurantId: rid } }),
      prisma.supplier.findMany({ where: { restaurantId: rid } }),
    ]);
    const catByName = new Map(invCats.map((c) => [c.name, c.id]));

    let created = 0;
    const existingIngredients = await prisma.ingredient.count({ where: { restaurantId: rid } });
    const ingTarget = Math.min(options.counts.ingredients, DEMO_INGREDIENTS.length);
    if (existingIngredients < ingTarget) {
      for (let i = 0; i < ingTarget; i++) {
        const seed = DEMO_INGREDIENTS[i];
        const exists = await prisma.ingredient.findFirst({
          where: { restaurantId: rid, name: seed.name },
          select: { id: true },
        });
        if (exists) continue;
        const ing = await prisma.ingredient.create({
          data: {
            restaurantId: rid,
            categoryId: catByName.get(seed.category) ?? invCats[0]?.id ?? null,
            locationId: locations[i % locations.length]?.id ?? null,
            supplierId: suppliers[i % suppliers.length]?.id ?? null,
            name: seed.name,
            sku: `ING-${String(i + 1).padStart(3, "0")}`,
            baseUnit: seed.unit,
            purchaseUnit: seed.unit,
            minimumStock: 10,
            reorderLevel: 20,
            maximumStock: 150,
            averageCost: seed.cost,
            isActive: true,
          },
        });
        const remaining = rng.chance(0.15)
          ? rng.int(0, 8) // low stock
          : rng.int(25, 110);
        const expiresAt = rng.chance(0.15)
          ? new Date(Date.now() + rng.int(-2, 5) * 86400_000) // expiring/expired
          : new Date(Date.now() + rng.int(15, 120) * 86400_000);
        await prisma.ingredientBatch.create({
          data: {
            restaurantId: rid,
            ingredientId: ing.id,
            locationId: ing.locationId,
            supplierId: ing.supplierId,
            batchNumber: `B-${String(i + 1).padStart(3, "0")}`,
            received: remaining + 20,
            remaining,
            unitCost: seed.cost,
            expiresAt,
          },
        });
        created++;
      }
    }

    // Purchase Orders
    const existingPOs = await prisma.purchaseOrder.count({ where: { restaurantId: rid } });
    const poTarget = Math.max(0, Math.min(25, options.counts.purchaseOrders - existingPOs));
    const ingredients = await prisma.ingredient.findMany({ where: { restaurantId: rid } });
    if (poTarget > 0 && suppliers.length > 0 && ingredients.length > 0) {
      const poStatuses: PurchaseStatus[] = [
        "RECEIVED",
        "RECEIVED",
        "ORDERED",
        "APPROVED",
        "AWAITING_APPROVAL",
        "DRAFT",
      ];
      for (let i = 0; i < poTarget; i++) {
        const picked = rng.pickMany(ingredients, 2);
        const items = picked.map((ing) => {
          const qty = rng.int(10, 40);
          const cost = Number(ing.averageCost);
          return {
            ingredientId: ing.id,
            ordered: qty,
            received: qty,
            unit: ing.purchaseUnit,
            unitFactor: 1,
            unitCost: cost,
            total: Number((qty * cost).toFixed(2)),
          };
        });
        const subtotal = items.reduce((s, x) => s + x.total, 0);
        await prisma.purchaseOrder.create({
          data: {
            restaurantId: rid,
            supplierId: rng.pick(suppliers).id,
            number: `PO-DEMO-${existingPOs + i + 1}`,
            status: rng.pick(poStatuses),
            total: subtotal,
            orderDate: rng.restaurantTimestamp(options.days),
            items: { create: items },
          },
        });
        created++;
      }
    }

    return created;
  });

  // 12. Notifications & Activity Logs
  await runModule("notifications", async () => {
    if (staff.length === 0) return 0;
    const actions = [
      "Approved customer order",
      "Completed kitchen ticket",
      "Verified payment settlement",
      "Confirmed table reservation",
      "Dispatched delivery order",
      "Marked table cleaned and available",
      "Flagged low inventory threshold",
      "Clocked in for shift",
    ];
    const rows = Array.from({ length: 40 }).map(() => {
      const user = rng.pick(staff);
      return {
        restaurantId: rid,
        userId: user.id,
        action: rng.pick(actions),
        entityType: rng.pick(["Order", "Payment", "Table", "Booking", "Delivery", "Inventory"]),
        createdAt: rng.restaurantTimestamp(Math.min(14, options.days)),
      };
    });
    await prisma.staffActivityLog.createMany({ data: rows });
    return rows.length;
  });

  const totalCreated = reports.reduce((sum, r) => sum + r.created, 0);
  return {
    restaurantId: rid,
    restaurantSlug: demo.slug,
    restaurantName: demo.name,
    seed: options.seed,
    days: options.days,
    totalCreated,
    durationMs: Date.now() - startedAt,
    generatedAt: new Date().toISOString(),
    modules: reports,
  };
}
