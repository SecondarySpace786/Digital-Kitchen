import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";

export const OWNER_PASSWORD = "owner-pass-123";

// 1x1 PNG; a trailing byte per file makes each image distinct.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmW2wAAAABJRU5ErkJggg==",
  "base64"
);

export async function writeImage(restaurantId: string, name: string) {
  const dir = path.join(process.cwd(), "public", "uploads", restaurantId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${name}.png`), Buffer.concat([PNG, Buffer.from(name)]));
  return `/uploads/${restaurantId}/${name}.png`;
}

/** An empty workspace with its owner, like a fresh registration. */
export async function createWorkspace(prisma: PrismaClient, tag: string) {
  const restaurant = await prisma.restaurant.create({
    data: { name: `Cafe ${tag}`, slug: `cafe-${tag}`, timezone: "Asia/Karachi", currency: "PKR" },
  });
  const owner = await prisma.user.create({
    data: {
      restaurantId: restaurant.id,
      name: `Owner ${tag}`,
      email: `owner-${tag}@example.test`,
      passwordHash: await bcrypt.hash(OWNER_PASSWORD, 4),
      role: "OWNER",
      phone: "+920000000",
    },
  });
  await prisma.kitchenStation.create({ data: { restaurantId: restaurant.id, name: "Main Kitchen", code: "MAIN" } });
  return { restaurant, owner, actor: { restaurantId: restaurant.id, userId: owner.id, role: "OWNER" } };
}

/** A workspace holding at least one record of every model. */
export async function createRichWorkspace(prisma: PrismaClient, tag: string) {
  const workspace = await createWorkspace(prisma, tag);
  const restaurantId = workspace.restaurant.id;
  const scope = { restaurantId };
  const at = new Date("2026-03-10T12:00:00.000Z");
  const image = (name: string) => writeImage(restaurantId, name);

  await prisma.restaurant.update({
    where: { id: restaurantId },
    data: {
      description: "Test kitchen",
      logoUrl: await image("logo"),
      coverImageUrl: await image("cover"),
      guestGuideImages: [{ url: await image("guide"), caption: "How to order" }],
      phone: "+921111111",
      email: `hello-${tag}@example.test`,
      address: "12 Mall Road",
      wifiSsid: "guest",
      wifiPassword: "welcome123",
      taxRate: "16.00",
      serviceChargeRate: "5.50",
      bankIban: "PK00TEST0000000001",
      bankAccountTitle: "Cafe Account",
      easypaisaNumber: "03000000000",
      floorZonesLayout: [{ zone: "Rooftop", x: 1 }],
    },
  });

  const station = await prisma.kitchenStation.create({ data: { ...scope, name: "Grill", code: "GRILL" } });
  const waiter = await prisma.user.create({
    data: {
      ...scope, name: "Sara Waiter", email: `sara-${tag}@example.test`, passwordHash: await bcrypt.hash("x", 4),
      role: "WAITER", avatarUrl: await image("sara"), assignedStationId: station.id,
    },
  });
  const table = await prisma.table.create({
    data: { ...scope, number: "T-1", zone: "Rooftop", capacity: 6, assignedWaiterId: waiter.id, posX: 40, posY: 80 },
  });
  const table2 = await prisma.table.create({ data: { ...scope, number: "T-2" } });
  const category = await prisma.menuCategory.create({
    data: { ...scope, name: "Burgers", imageUrl: await image("burgers"), sortOrder: 2 },
  });
  const dish = await prisma.menuItem.create({
    data: {
      ...scope, categoryId: category.id, kitchenStationId: station.id, name: "Truffle Burger",
      basePrice: "980.50", imageUrl: await image("truffle"), allergens: ["dairy"], isFeatured: true,
      variants: { create: [{ name: "Large", priceDelta: "150.00", isDefault: true }] },
      modifiers: { create: [{ groupName: "Extras", name: "Cheese", priceDelta: "60.25" }] },
    },
    include: { variants: true, modifiers: true },
  });
  await prisma.menuItem.create({ data: { ...scope, categoryId: category.id, name: "Plain Burger", basePrice: "500" } });
  const combo = await prisma.comboDeal.create({
    data: {
      ...scope, name: "Lunch Deal", comboPrice: "1200", originalPrice: "1500", imageUrl: await image("combo"),
      items: { create: [{ menuItemId: dish.id, quantity: 2 }] },
    },
  });
  const customer = await prisma.customer.create({
    data: { ...scope, name: "Ali", email: `ali-${tag}@example.test`, phone: "+923", loyaltyPoints: 120, totalVisits: 4 },
  });

  const order = await prisma.order.create({
    data: {
      ...scope, tableId: table.id, customerId: customer.id, approvedById: workspace.owner.id, orderNumber: "ORD-1",
      status: "COMPLETED", subtotal: "2350.75", taxAmount: "376.12", serviceCharge: "129.29", discountAmount: "100",
      tipAmount: "50", totalAmount: "2806.16", createdAt: at, completedAt: at, notes: "No onions",
      items: {
        create: [
          {
            menuItemId: dish.id, kitchenStationId: station.id, nameSnapshot: "Truffle Burger", unitPrice: "1190.75",
            quantity: 1, createdAt: at, status: "SERVED",
            selectedVariant: { id: dish.variants[0].id, name: "Large" },
            selectedModifiers: [{ id: dish.modifiers[0].id, name: "Cheese" }],
          },
          { comboDealId: combo.id, nameSnapshot: "Lunch Deal", unitPrice: "1160", createdAt: at },
        ],
      },
    },
  });
  const delivery = await prisma.order.create({
    data: {
      ...scope, orderNumber: "ORD-2", orderType: "DELIVERY", status: "PREPARING", subtotal: "500",
      deliveryFee: "150", totalAmount: "650", deliveryAddress: "House 1", createdAt: at,
    },
  });
  const payment = await prisma.payment.create({
    data: {
      ...scope, orderId: order.id, amount: "1400", tipAmount: "25", totalPaid: "1425", method: "CASH",
      status: "SUCCEEDED", splitLabel: "Guest 1", providerEventId: `evt_${tag}`, createdAt: at,
    },
  });
  await prisma.payment.create({
    data: {
      ...scope, orderId: order.id, amount: "1406.16", tipAmount: "25", totalPaid: "1431.16", method: "CARD",
      status: "REFUNDED", splitLabel: "Guest 2", createdAt: at,
    },
  });
  await prisma.digitalReceipt.create({
    data: {
      ...scope, orderId: order.id, paymentId: payment.id, receiptNumber: `RCP-${tag}`,
      payload: { total: "2806.16", orderId: order.id }, createdAt: at,
    },
  });
  await prisma.serviceRequest.create({
    data: { ...scope, tableId: table.id, type: "WATER", status: "RESOLVED", handledById: waiter.id, createdAt: at },
  });
  await prisma.loyaltyTransaction.create({
    data: { ...scope, customerId: customer.id, orderId: order.id, pointsDelta: 120, reason: "Order ORD-1", createdAt: at },
  });
  await prisma.review.create({
    data: { ...scope, tableId: table.id, orderId: order.id, customerId: customer.id, rating: 5, comment: "Great", createdAt: at },
  });
  await prisma.gameSession.create({
    data: {
      ...scope, hostTableId: table.id, guestTableId: table2.id, gameType: "TRIVIA", mode: "CROSS_TABLE",
      status: "FINISHED", state: { turn: table.id }, createdAt: at,
    },
  });
  await prisma.tableBooking.create({
    data: { ...scope, guestName: "Zed", guestPhone: "+924", tableNumber: "T-2", reservedFor: new Date("2030-01-01T10:00:00Z"), status: "CONFIRMED", createdAt: at },
  });
  await prisma.tableBooking.create({
    data: { ...scope, type: "WAITLIST", guestName: "Ann", guestPhone: "+925", status: "CANCELLED", createdAt: at },
  });
  const rider = await prisma.deliveryRider.create({
    data: { ...scope, riderCode: `RDR-${tag}`, name: "Bilal Rider", phone: "+926", photoUrl: await image("rider") },
  });
  await prisma.delivery.create({
    data: {
      ...scope, orderId: delivery.id, riderId: rider.id, deliveryCode: "DEL-1", customerName: "Ali",
      customerPhone: "+923", deliveryAddress: "House 1", orderAmount: "650", deliveryFee: "150", createdAt: at,
      statusHistory: { create: [{ status: "PENDING", changedBy: waiter.id, createdAt: at }] },
      messages: { create: [{ senderType: "RIDER", senderName: "Bilal", message: "On my way", createdAt: at }] },
    },
  });
  await prisma.deliverySettings.create({
    data: { ...scope, defaultFee: "150", minOrderAmount: "300", areaFees: { DHA: 200 } },
  });
  await prisma.staffShift.create({
    data: { ...scope, userId: waiter.id, clockInAt: at, clockOutAt: new Date(at.getTime() + 3_600_000), totalMinutes: 60 },
  });
  await prisma.staffActivityLog.create({
    data: { ...scope, userId: workspace.owner.id, action: "Updated menu", entityType: "MenuItem", entityId: dish.id, createdAt: at },
  });
  await prisma.posSettings.create({ data: { restaurantId, barcodes: { "8901": dish.id } } });
  await prisma.posHeldOrder.create({
    data: { restaurantId, reference: "Held", total: 100, createdByName: "Owner", payload: { items: [{ menuItemId: dish.id }] } },
  });

  return { ...workspace, waiter, dish, customer, table };
}
