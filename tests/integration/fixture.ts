import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { Prisma, type PrismaClient } from "@prisma/client";
import { delegate } from "@/lib/backup/database";
import { ENTITIES } from "@/lib/backup/registry";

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

/** Children first, because stock and ledger rows refuse to lose the records they refer to. */
export async function removeWorkspace(prisma: PrismaClient, restaurantId: string) {
  for (const spec of [...ENTITIES].reverse()) await delegate(prisma, spec.model).deleteMany({ where: spec.scope(restaurantId) });
}

/** Adds a plain row to every backed-up model that has none yet, so a new table is tested without touching this file. */
async function fillUncovered(prisma: PrismaClient, restaurantId: string, at: Date) {
  const models = Prisma.dmmf.datamodel.models;
  const enums = new Map(Prisma.dmmf.datamodel.enums.map((e) => [e.name, e.values[0].name]));
  const existing = async (model: string): Promise<Record<string, unknown> | null> => {
    const spec = ENTITIES.find((e) => e.model === model);
    return spec ? (await delegate(prisma, spec.model).findMany({ where: spec.scope(restaurantId), take: 1 }))[0] ?? null : null;
  };
  for (const spec of ENTITIES) {
    if (await existing(spec.model)) continue;
    const fields = models.find((m) => m.name === spec.model)!.fields;
    const data: Record<string, unknown> = {};
    for (const [column, model] of Object.entries(spec.refs ?? {})) {
      const parent = model === spec.model ? null : await existing(model);
      if (parent) data[column] = parent.id;
    }
    for (const field of fields) {
      if (field.kind === "object") {
        const [column] = field.relationFromFields ?? [];
        if (!column) continue;
        const parent = field.type === "Restaurant" ? { id: restaurantId } : field.type === spec.model ? null : await existing(field.type);
        if (parent) data[column] = parent[field.relationToFields![0]];
      } else if (field.isRequired && !field.hasDefaultValue && !field.isUpdatedAt && !field.isList && data[field.name] === undefined) {
        const samples: Record<string, unknown> = { String: `${spec.model} ${field.name} ${restaurantId.slice(-8)}`, Int: 1, Decimal: 1, Float: 1, Boolean: true, DateTime: at, Json: {}, Bytes: PNG };
        data[field.name] = field.kind === "enum" ? enums.get(field.type) : samples[field.type];
      }
    }
    await delegate(prisma, spec.model).createMany({ data: [data] });
  }
}

/** Group orders, split bills, complaints and compensation, with live-visit secrets that must never be exported. */
async function createCareRecords(prisma: PrismaClient, ids: { restaurantId: string; at: Date; customerId: string; tableId: string; orderId: string; dishId: string; stationId: string; waiterId: string }) {
  const { at, customerId, tableId, orderId, dishId, stationId, waiterId } = ids;
  const scope = { restaurantId: ids.restaurantId };
  const session = await prisma.diningSession.create({ data: { ...scope, tableId, status: "CLOSED", openedAt: at, closedAt: at } });
  await prisma.order.update({ where: { id: orderId }, data: { diningSessionId: session.id, guestKey: "secret-guest-key" } });
  const [item] = await prisma.orderItem.findMany({ where: { orderId }, orderBy: { id: "asc" } });
  const payment = await prisma.payment.findFirstOrThrow({ where: { orderId, status: "SUCCEEDED" } });
  const review = await prisma.review.findFirstOrThrow({ where: scope });
  const request = await prisma.serviceRequest.findFirstOrThrow({ where: scope });

  const people = [];
  for (const name of ["Abdul", "Bilal"]) {
    people.push(await prisma.guestParticipant.create({ data: { ...scope, sessionId: session.id, tableId, name, isOrganizer: name === "Abdul", customerId: name === "Abdul" ? customerId : null, guestKey: `secret-${name}`, joinedAt: at, leftAt: at } }));
  }
  await prisma.orderItemShare.create({ data: { ...scope, orderId, orderItemId: item.id, participantId: people[0].id, isShared: true, sharedWith: people.map((p) => p.id) } });
  await prisma.paymentShare.create({ data: { ...scope, orderId, paymentId: payment.id, mode: "SPLIT_SHARED", payerKey: "secret-payer", participantId: people[0].id, itemAmounts: [{ orderItemId: item.id, cents: 100 }], createdAt: at } });
  await prisma.serviceRequestDetail.create({ data: { ...scope, tableId, serviceRequestId: request.id, sessionId: session.id, guestKey: "secret-request", kind: "WATER", stage: "COMPLETED", createdAt: at } });
  await prisma.customerPreference.create({ data: { ...scope, customerId, language: "ur", allergies: ["Nuts"], favourites: [dishId] } });
  await prisma.reviewScreening.create({ data: { ...scope, reviewId: review.id, status: "REGISTERED", method: "LOCAL", confidence: 85, categories: ["Cold food"], guestKey: "secret-review", createdAt: at } });
  await prisma.complaintCategory.create({ data: { ...scope, group: "Service", name: "Valet parking", createdAt: at } });
  const complaint = await prisma.complaint.create({
    data: {
      ...scope, reference: "CMP-2026-FIXED1", title: "Cold food", category: "Cold food", categoryGroup: "Food Quality", status: "RESOLVED", source: "GUEST_REVIEW", description: "Roll thanda tha.",
      customerId, sessionId: session.id, tableId, orderId, menuItemId: dishId, stationId, assignedToId: waiterId, waiterId, reviewId: review.id, guestKey: "secret-complaint", resolvedAt: at, createdAt: at,
      events: { create: [{ ...scope, kind: "NOTE", message: "Fryer was off", actorId: waiterId, actorName: "Sara Waiter", createdAt: at }] },
      attachments: { create: [{ ...scope, fileName: "roll.png", mime: "image/png", size: PNG.length, content: PNG, createdAt: at }] },
      followUps: { create: [{ ...scope, dueAt: at, assignedToId: waiterId, createdAt: at }] },
    },
  });
  const recovery = (type: string, status: string, value: number, minutes: number) =>
    prisma.serviceRecovery.create({ data: { ...scope, complaintId: complaint.id, customerId, type, status, value, reason: "Cold food", orderId, paymentId: payment.id, requestedById: waiterId, requestedByName: "Sara Waiter", createdAt: new Date(at.getTime() + minutes * 60_000), completedAt: status === "COMPLETED" ? at : null } });
  const done = await recovery("PARTIAL_REFUND", "COMPLETED", 100, 1);
  await recovery("FIXED_DISCOUNT", "PENDING", 50, 2);
  await prisma.paymentRefund.create({ data: { ...scope, paymentId: payment.id, orderId, recoveryId: done.id, amount: 100, reason: "Cold food", createdAt: at } });

  await prisma.customerSession.create({ data: { ...scope, customerId, channel: "EMAIL", contact: "x@example.test", tokenHash: `secret-token-${scope.restaurantId}`, expiresAt: new Date(Date.now() + 1e9) } });
  await prisma.contactVerification.create({ data: { ...scope, channel: "EMAIL", contact: "x@example.test", codeHash: "secret-code", expiresAt: new Date(Date.now() + 1e9) } });
  await prisma.staffAlert.create({ data: { ...scope, dedupeKey: "k", audience: ["OWNER"], title: "t", message: "secret-alert", href: "/" } });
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

  const shelf = await prisma.inventoryCategory.create({ data: { ...scope, name: "Dry goods" } });
  await prisma.ingredient.updateMany({ where: scope, data: { categoryId: shelf.id } });
  const store = await prisma.storageLocation.create({ data: { ...scope, name: "Dry store" } });
  await prisma.ingredient.updateMany({ where: scope, data: { locationId: store.id } });
  await prisma.customRole.create({ data: { ...scope, name: "Shift lead", permissions: ["orders.serve"], createdAt: at } });
  await createCareRecords(prisma, { restaurantId, at, customerId: customer.id, tableId: table.id, orderId: order.id, dishId: dish.id, stationId: station.id, waiterId: waiter.id });

  await fillUncovered(prisma, restaurantId, at);

  return { ...workspace, waiter, dish, customer, table };
}
