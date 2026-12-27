import type { OrderStatus } from "@prisma/client";
import { SeededRandom } from "@/lib/demo/prng";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { ensureDemoWorkspace } from "@/services/demo/generator.service";

export interface DemoScenarioDef {
  id: string;
  title: string;
  description: string;
  expectedResult: string;
  verifyPath: string;
  category: "Orders" | "Floor" | "Guests" | "Delivery" | "Inventory";
}

export const DEMO_SCENARIOS: DemoScenarioDef[] = [
  {
    id: "dinner_rush",
    title: "Dinner Rush (20 Orders)",
    description: "Creates 20 simultaneous dine-in & takeaway orders across multiple kitchen stations.",
    expectedResult: "20 new active orders appear on Orders & KDS.",
    verifyPath: "/dashboard/orders",
    category: "Orders",
  },
  {
    id: "kitchen_overload",
    title: "Kitchen Overload (RUSH)",
    description: "Creates 10 high-priority RUSH orders currently in PREPARING state.",
    expectedResult: "KDS fills with RUSH badges & live timers.",
    verifyPath: "/dashboard/kitchen",
    category: "Orders",
  },
  {
    id: "pending_approvals",
    title: "Multiple Pending Approvals",
    description: "Places 8 new QR orders awaiting staff approval.",
    expectedResult: "Overview order status bar & Orders show 8 pending approvals.",
    verifyPath: "/dashboard/orders",
    category: "Orders",
  },
  {
    id: "ready_at_pass",
    title: "Ready Orders at Pass",
    description: "Marks up to 6 active orders as READY for waiter pickup.",
    expectedResult: "Ready count increments on Overview, Waiter Hub, and KDS.",
    verifyPath: "/dashboard/waiter",
    category: "Orders",
  },
  {
    id: "full_house",
    title: "Fully Occupied Restaurant",
    description: "Sets all demo dining tables to OCCUPIED.",
    expectedResult: "100% occupancy on Floor Map & Overview.",
    verifyPath: "/dashboard/floor-map",
    category: "Floor",
  },
  {
    id: "empty_floor",
    title: "Empty Restaurant",
    description: "Marks all demo dining tables AVAILABLE and resolves open calls.",
    expectedResult: "Clean floor ready for new guests.",
    verifyPath: "/dashboard/floor-map",
    category: "Floor",
  },
  {
    id: "waiter_calls",
    title: "Multiple Waiter Calls",
    description: "Creates 5 live guest service requests (Water, Bill, Cutlery, Call Waiter).",
    expectedResult: "Active call alerts show on Waiter Hub & header bell.",
    verifyPath: "/dashboard/waiter",
    category: "Floor",
  },
  {
    id: "one_star_review",
    title: "One-Star Complaint Review",
    description: "Adds a realistic 1-star negative guest review for complaint handling.",
    expectedResult: "Appears at the top of Guest Reviews.",
    verifyPath: "/dashboard/reviews",
    category: "Guests",
  },
  {
    id: "low_inventory",
    title: "Low Inventory Alert",
    description: "Drops 5 ingredient batches to critically low stock levels.",
    expectedResult: "Low stock indicators appear in Inventory.",
    verifyPath: "/dashboard",
    category: "Inventory",
  },
];

export interface SimulationTickEvent {
  timestamp: string;
  type: "ORDER_CREATED" | "ORDER_ADVANCED" | "WAITER_CALL" | "TABLE_CLEANED";
  summary: string;
  entityRef?: string;
}

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PENDING_APPROVAL: "APPROVED",
  APPROVED: "PREPARING",
  PREPARING: "READY",
  READY: "SERVED",
  SERVED: "COMPLETED",
};

/**
 * Executes a single atomic, Vercel-safe simulation step on the isolated DEMO workspace.
 * Triggered by an active browser interval so no long-lived serverless timers are used.
 */
export async function runDemoSimulationTick(): Promise<SimulationTickEvent> {
  const demo = await ensureDemoWorkspace();
  const rid = demo.id;
  const rng = new SeededRandom(Date.now());
  const roll = rng.next();

  // 1. Advance an existing active order (50% chance)
  if (roll < 0.5) {
    const activeOrder = await prisma.order.findFirst({
      where: {
        restaurantId: rid,
        status: { in: ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED"] },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, orderNumber: true, status: true, totalAmount: true },
    });

    if (activeOrder) {
      const next = NEXT_STATUS[activeOrder.status];
      if (next) {
        await prisma.order.update({
          where: { id: activeOrder.id },
          data: {
            status: next,
            ...(next === "COMPLETED" ? { completedAt: new Date() } : {}),
          },
        });
        if (next === "COMPLETED") {
          await prisma.payment.create({
            data: {
              restaurantId: rid,
              orderId: activeOrder.id,
              method: rng.pick(["CASH", "CARD", "EASYPAISA", "JAZZCASH"]),
              status: "SUCCEEDED",
              amount: activeOrder.totalAmount,
              tipAmount: rng.chance(0.3) ? 100 : 0,
              totalPaid: Number(activeOrder.totalAmount) + (rng.chance(0.3) ? 100 : 0),
            },
          });
        }
        return {
          timestamp: new Date().toISOString(),
          type: "ORDER_ADVANCED",
          summary: `Order #${activeOrder.orderNumber} moved ${activeOrder.status.replaceAll("_", " ")} → ${next.replaceAll("_", " ")}`,
          entityRef: activeOrder.orderNumber,
        };
      }
    }
  }

  // 2. Create a fresh order (30% chance or fallback)
  if (roll < 0.8) {
    const [menuItems, tables] = await Promise.all([
      prisma.menuItem.findMany({ where: { restaurantId: rid, isAvailable: true }, take: 30 }),
      prisma.table.findMany({ where: { restaurantId: rid, isActive: true }, take: 20 }),
    ]);

    if (menuItems.length > 0) {
      const picked = rng.pickMany(menuItems, rng.int(1, 3));
      const subtotal = picked.reduce((s, m) => s + Number(m.basePrice), 0);
      const tax = Number((subtotal * 0.05).toFixed(2));
      const total = Number((subtotal + tax).toFixed(2));
      const orderNumber = `SIM-${Date.now().toString().slice(-6)}`;
      const table = tables.length > 0 ? rng.pick(tables) : null;

      await prisma.order.create({
        data: {
          restaurantId: rid,
          tableId: table?.id ?? null,
          orderNumber,
          orderType: table ? "DINE_IN" : "TAKEAWAY",
          status: "PENDING_APPROVAL",
          priority: rng.chance(0.25) ? "RUSH" : "NORMAL",
          subtotal,
          taxAmount: tax,
          totalAmount: total,
          guestName: "Live Sim Guest",
          items: {
            create: picked.map((m) => ({
              menuItemId: m.id,
              kitchenStationId: m.kitchenStationId,
              nameSnapshot: m.name,
              unitPrice: m.basePrice,
              quantity: 1,
              status: "PENDING",
            })),
          },
        },
      });
      if (table) {
        await prisma.table.update({
          where: { id: table.id },
          data: { status: "OCCUPIED" },
        });
      }
      return {
        timestamp: new Date().toISOString(),
        type: "ORDER_CREATED",
        summary: `New live order #${orderNumber} placed${table ? ` on Table ${table.number}` : ""} (PKR ${total})`,
        entityRef: orderNumber,
      };
    }
  }

  // 3. Create a waiter call or mark a table cleaned
  const dirtyTable = await prisma.table.findFirst({
    where: { restaurantId: rid, status: "NEEDS_CLEANING" },
  });
  if (dirtyTable) {
    await prisma.table.update({
      where: { id: dirtyTable.id },
      data: { status: "AVAILABLE" },
    });
    return {
      timestamp: new Date().toISOString(),
      type: "TABLE_CLEANED",
      summary: `Table ${dirtyTable.number} cleaned and marked AVAILABLE`,
      entityRef: dirtyTable.number,
    };
  }

  const anyTable = await prisma.table.findFirst({
    where: { restaurantId: rid, isActive: true },
  });
  if (anyTable) {
    const callType = rng.pick(["WAITER_CALL", "WATER", "BILL", "CUTLERY"] as const);
    await prisma.serviceRequest.create({
      data: {
        restaurantId: rid,
        tableId: anyTable.id,
        type: callType,
        message: "Simulated guest assistance request",
        status: "OPEN",
      },
    });
    return {
      timestamp: new Date().toISOString(),
      type: "WAITER_CALL",
      summary: `Guest at Table ${anyTable.number} requested ${callType.replaceAll("_", " ")}`,
      entityRef: anyTable.number,
    };
  }

  return {
    timestamp: new Date().toISOString(),
    type: "ORDER_ADVANCED",
    summary: "No active demo entities found — generate demo data first.",
  };
}

export async function triggerDemoScenario(scenarioId: string) {
  const demo = await ensureDemoWorkspace();
  const rid = demo.id;
  const rng = new SeededRandom(Date.now());
  const scenario = DEMO_SCENARIOS.find((s) => s.id === scenarioId);
  if (!scenario) {
    throw new AppError("Unknown demo scenario.", 400);
  }

  const spawnOrders = async (
    count: number,
    status: OrderStatus,
    priority: "NORMAL" | "HIGH" | "RUSH"
  ) => {
    const [menuItems, tables] = await Promise.all([
      prisma.menuItem.findMany({ where: { restaurantId: rid }, take: 30 }),
      prisma.table.findMany({ where: { restaurantId: rid, isActive: true }, take: 20 }),
    ]);
    if (menuItems.length === 0) {
      throw new AppError("Generate menu items in the demo workspace first.", 400);
    }
    for (let i = 0; i < count; i++) {
      const picked = rng.pickMany(menuItems, rng.int(1, 3));
      const subtotal = picked.reduce((s, m) => s + Number(m.basePrice), 0);
      const total = Number((subtotal * 1.05).toFixed(2));
      const table = tables.length > 0 ? tables[i % tables.length] : null;
      await prisma.order.create({
        data: {
          restaurantId: rid,
          tableId: table?.id ?? null,
          orderNumber: `SC-${Date.now().toString().slice(-5)}-${i + 1}`,
          orderType: table ? "DINE_IN" : "TAKEAWAY",
          status,
          priority,
          subtotal,
          taxAmount: Number((subtotal * 0.05).toFixed(2)),
          totalAmount: total,
          guestName: `Scenario Guest ${i + 1}`,
          items: {
            create: picked.map((m) => ({
              menuItemId: m.id,
              kitchenStationId: m.kitchenStationId,
              nameSnapshot: m.name,
              unitPrice: m.basePrice,
              quantity: 1,
              status: status === "PREPARING" ? "PREPARING" : "PENDING",
            })),
          },
        },
      });
    }
    return count;
  };

  let affected = 0;
  switch (scenarioId) {
    case "dinner_rush":
      affected = await spawnOrders(20, "APPROVED", "HIGH");
      break;
    case "kitchen_overload":
      affected = await spawnOrders(10, "PREPARING", "RUSH");
      break;
    case "pending_approvals":
      affected = await spawnOrders(8, "PENDING_APPROVAL", "NORMAL");
      break;
    case "ready_at_pass": {
      const toReady = await prisma.order.findMany({
        where: { restaurantId: rid, status: { in: ["APPROVED", "PREPARING"] } },
        take: 6,
        select: { id: true },
      });
      if (toReady.length > 0) {
        const res = await prisma.order.updateMany({
          where: { id: { in: toReady.map((o) => o.id) } },
          data: { status: "READY" },
        });
        affected = res.count;
      }
      break;
    }
    case "full_house": {
      const res = await prisma.table.updateMany({
        where: { restaurantId: rid, isActive: true },
        data: { status: "OCCUPIED" },
      });
      affected = res.count;
      break;
    }
    case "empty_floor": {
      const res = await prisma.table.updateMany({
        where: { restaurantId: rid, isActive: true },
        data: { status: "AVAILABLE" },
      });
      await prisma.serviceRequest.updateMany({
        where: { restaurantId: rid, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
        data: { status: "RESOLVED", resolvedAt: new Date() },
      });
      affected = res.count;
      break;
    }
    case "waiter_calls": {
      const tables = await prisma.table.findMany({
        where: { restaurantId: rid, isActive: true },
        take: 5,
      });
      const types = ["WAITER_CALL", "WATER", "BILL", "CUTLERY", "WAITER_CALL"] as const;
      for (let i = 0; i < tables.length; i++) {
        await prisma.serviceRequest.create({
          data: {
            restaurantId: rid,
            tableId: tables[i].id,
            type: types[i],
            message: `Scenario request at Table ${tables[i].number}`,
            status: "OPEN",
          },
        });
        affected++;
      }
      break;
    }
    case "one_star_review":
      await prisma.review.create({
        data: {
          restaurantId: rid,
          rating: 1,
          comment:
            "Order arrived very late and food was cold. Please fix kitchen coordination.",
        },
      });
      affected = 1;
      break;
    case "low_inventory": {
      const batches = await prisma.ingredientBatch.findMany({
        where: { restaurantId: rid },
        take: 5,
        select: { id: true },
      });
      if (batches.length > 0) {
        const res = await prisma.ingredientBatch.updateMany({
          where: { id: { in: batches.map((b) => b.id) } },
          data: { remaining: 2 },
        });
        affected = res.count;
      }
      break;
    }
  }

  return {
    scenario,
    affected,
    message: `${scenario.title} executed (${affected} records updated).`,
  };
}
