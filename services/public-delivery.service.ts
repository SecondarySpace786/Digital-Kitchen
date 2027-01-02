import "server-only";
import { cachedMenu } from "@/services/menu-cache.service";
import { inBackground } from "@/lib/background";
import { randomUUID } from "node:crypto";
import type { Delivery, PaymentMethod, Prisma } from "@prisma/client";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { linkCustomer } from "@/services/cx/customer-link.service";
import { provenIdentity, readGuestIdentity } from "@/services/cx/identity.service";
import type { CookieReader } from "@/services/guest.service";
import { recognize } from "@/services/cx/recognition.service";
import { assertChosen, holdBenefits, priceBenefits, priceCart } from "@/services/loyalty/checkout.service";
import { benefitChoiceSchema } from "@/lib/validations/guest";
import { billTotals } from "@/lib/bill-totals";
import { isValidPhoneNumber, parsePhoneNumber } from "libphonenumber-js";
import { z } from "zod";
import { AppError, NotFoundError } from "@/lib/errors";
import { orderIdFor } from "@/lib/order-id";
import { refuseIfEarlierArrived } from "@/services/orders/earlier-order.service";
import { issueOrderNumber } from "@/services/orders/order-number.service";
import { normalizeOrderSearchQuery } from "@/lib/order-number";
import { assertOpenForGuests } from "@/services/organization/guests";
import { prisma } from "@/lib/prisma";
import { sendOrderConfirmationEmail } from "@/lib/email";
import { isOnlinePaymentConfigured } from "@/lib/payments";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { deliveryAreas, readRules } from "@/services/delivery/config.service";
import { CUSTOMER } from "@/services/delivery/job.service";
import { mapConfig } from "@/services/delivery/maps.service";
import { assertPayment, attachPlan, placeInput, planDelivery } from "@/services/delivery/order.service";
import { deliveryReady } from "@/services/delivery/ready";
import { deliverySoon } from "@/services/delivery/soon";
import { assertReachableForOnlineOrders, isConfirmationLate } from "@/services/local-hub/outage.service";

export interface AreaFeeOption {
  area: string;
  fee: number;
}

function parseAreaFees(raw: unknown): AreaFeeOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (
        entry &&
        typeof entry === "object" &&
        "area" in entry &&
        "fee" in entry &&
        typeof (entry as { area: unknown }).area === "string"
      ) {
        const feeNum = Number((entry as { fee: unknown }).fee);
        const area = (entry as { area: string }).area.trim();
        if (area && Number.isFinite(feeNum) && feeNum >= 0) {
          return { area, fee: feeNum };
        }
      }
      return null;
    })
    .filter((x): x is AreaFeeOption => x !== null);
}

function normalizePhoneToE164(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith("+")) {
      if (!isValidPhoneNumber(trimmed)) return null;
      return parsePhoneNumber(trimmed)?.number ?? null;
    }
    if (!isValidPhoneNumber(trimmed, "PK")) return null;
    return parsePhoneNumber(trimmed, "PK")?.number ?? null;
  } catch {
    return null;
  }
}

export async function getPublicDeliveryMenu(slug: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      logoUrl: true,
      coverImageUrl: true,
      phone: true,
      address: true,
      currency: true,
      openingTime: true,
      closingTime: true,
      openingDays: true,
      taxRate: true,
      deliverySettings: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const [categories, items] = await cachedMenu(restaurant.id, "delivery", () => Promise.all([
    prisma.menuCategory.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
      },
    }),
    prisma.menuItem.findMany({
      where: { restaurantId: restaurant.id, isAvailable: true },
      orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
      include: {
        category: { select: { name: true } },
        variants: { orderBy: { priceDelta: "asc" } },
        modifiers: { orderBy: [{ groupName: "asc" }, { name: "asc" }] },
      },
    }),
  ]));

  const ds = restaurant.deliverySettings;
  const areaFees = parseAreaFees(ds?.areaFees);
  const onlinePaymentConfigured = isOnlinePaymentConfigured();
  const rules = (await deliveryReady()) ? await readRules(restaurant.id) : null;

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      slug: restaurant.slug,
      description: restaurant.description,
      logoUrl: restaurant.logoUrl,
      coverImageUrl: restaurant.coverImageUrl,
      phone: restaurant.phone,
      address: restaurant.address,
      currency: restaurant.currency,
      openingTime: restaurant.openingTime,
      closingTime: restaurant.closingTime,
      openingDays: restaurant.openingDays,
      taxRate: Number(restaurant.taxRate),
    },
    deliverySettings: {
      isEnabled: ds?.isEnabled ?? true,
      defaultFee: Number(ds?.defaultFee ?? 0),
      minOrderAmount: Number(ds?.minOrderAmount ?? 0),
      freeDeliveryThreshold: ds?.freeDeliveryThreshold
        ? Number(ds.freeDeliveryThreshold)
        : null,
      estimatedMinutes: ds?.estimatedMinutes ?? 35,
      availableHours: ds?.availableHours ?? "11:00 AM - 11:00 PM",
      areaFees,
      onlinePaymentConfigured,
      /** Set once zones, maps and delivery times are available. */
      live: rules && {
        map: mapConfig(), pickup: rules.pickup, hours: rules.settings.hours, requirePin: rules.settings.requirePin, addressSearch: rules.settings.addressSearch,
        scheduling: rules.settings.schedule.enabled, guestCheckout: rules.settings.customer.guestCheckout, cash: rules.settings.cod.enabled && rules.standard.methods.includes("CASH"),
        areas: deliveryAreas(rules),
        zoned: rules.zones.some((z) => z.isActive),
      },
    },
    categories,
    items: items.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      name: item.name,
      description: item.description,
      basePrice: Number(item.basePrice),
      imageUrl: item.imageUrl,
      isVegetarian: item.isVegetarian,
      isVegan: item.isVegan,
      isGlutenFree: item.isGlutenFree,
      isFeatured: item.isFeatured,
      prepTimeMinutes: item.prepTimeMinutes,
      variants: item.variants.map((v) => ({
        id: v.id,
        name: v.name,
        priceDelta: Number(v.priceDelta),
        isDefault: v.isDefault,
      })),
      modifiers: item.modifiers.map((m) => ({
        id: m.id,
        groupName: m.groupName,
        name: m.name,
        priceDelta: Number(m.priceDelta),
        isRequired: m.isRequired,
        maxSelect: m.maxSelect,
      })),
    })),
  };
}

export const createPublicDeliveryOrderSchema = benefitChoiceSchema.extend(placeInput.shape).extend({
  customerName: z.string().trim().min(2, "Full name is required.").max(80),
  customerPhone: z
    .string()
    .trim()
    .transform((val, ctx) => {
      const normalized = normalizePhoneToE164(val);
      if (!normalized) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Please enter a valid phone number (e.g. 0340 1234567 for PK).",
        });
        return z.NEVER;
      }
      return normalized;
    }),
  customerEmail: z.string().trim().email().optional().or(z.literal("")),
  houseNumber: z.string().trim().min(1, "House number is required.").max(60),
  street: z.string().trim().min(1, "Street is required.").max(100),
  area: z.string().trim().min(2, "Area is required.").max(100),
  city: z.string().trim().min(2, "City is required.").max(80),
  deliveryInstructions: z.string().trim().max(300).optional().or(z.literal("")),
  paymentMethod: z.enum(["CASH", "CARD"]).default("CASH"),
  requestId: z.string().trim().min(16).max(64).optional(),
  /** Orders this browser sent before that were never answered. */
  unconfirmedIds: z.array(z.string().min(16).max(64)).max(5).default([]),
  /** What the customer saw, so a price that changed meanwhile is shown again instead of charged. */
  expectedTotal: z.number().min(0).max(100_000_000).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(50),
        variantId: z.string().optional().nullable(),
        modifierIds: z.array(z.string()).default([]),
        notes: z.string().trim().max(200).optional().or(z.literal("")),
      })
    )
    .min(1, "Your cart is empty."),
});

export async function createPublicDeliveryOrder(
  slug: string,
  input: z.infer<typeof createPublicDeliveryOrderSchema>,
  readCookie: CookieReader
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      currency: true,
      taxRate: true,
      timezone: true,
      whatsappAlertPhone: true,
      alertNewOrder: true,
      deliverySettings: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  await assertOpenForGuests(restaurant.id, input.scheduledFor ? new Date(input.scheduledFor) : new Date());

  const ds = restaurant.deliverySettings;
  if (ds && !ds.isEnabled) {
    throw new AppError(
      "Online delivery ordering is currently paused by the restaurant.",
      400,
      "DELIVERY_DISABLED"
    );
  }

  const onlinePaymentConfigured = isOnlinePaymentConfigured();
  if (input.paymentMethod === "CARD" && !onlinePaymentConfigured) {
    throw new AppError(
      "Online card payment is not configured. Please choose Cash on Delivery.",
      400,
      "ONLINE_PAYMENT_UNAVAILABLE"
    );
  }

  const orderId = orderIdFor("web", restaurant.id, input.requestId ?? randomUUID());
  const placedBefore = async (db: Prisma.TransactionClient) => {
    if (!input.requestId) return null;
    const order = await db.order.findFirst({ where: { id: orderId, restaurantId: restaurant.id }, include: { items: true, delivery: true } });
    return order?.delivery ? { order, delivery: order.delivery } : null;
  };
  const answer = async (placed: Parameters<typeof summarize>[0]) => ({ ...summarize(placed), lateConfirmation: placed.order.status === "PENDING_APPROVAL" && (await isConfirmationLate(restaurant.id)) });
  const earlier = await placedBefore(prisma);
  if (earlier) return answer(earlier);
  await refuseIfEarlierArrived(restaurant.id, input.unconfirmedIds.map((id) => orderIdFor("web", restaurant.id, id)));
  await assertReachableForOnlineOrders(restaurant.id);

  const verified = await readGuestIdentity(restaurant.id, readCookie);
  const customerProven = verified?.customerId ?? null;
  const live = await deliveryReady();
  if (live && !verified && !(await readRules(restaurant.id)).settings.customer.guestCheckout) {
    throw new AppError("Please confirm your phone number or email first. This restaurant takes orders from signed-in customers only.", 401, "SIGN_IN_NEEDED");
  }
  const { lines } = await priceCart(prisma, restaurant.id, customerProven, input.voucherIds, input.items);
  const priceOf = (list: typeof lines) => sumMoney(list.map((line) => lineTotal(line.unitPrice, line.quantity)));
  const subtotal = priceOf(lines);
  // Free dishes come after the chosen ones and must not help to reach a minimum.
  const chosen = priceOf(lines.slice(0, input.items.length));
  const minOrder = Number(ds?.minOrderAmount ?? 0);
  const plan = await planDelivery(restaurant.id, { place: input, subtotal: chosen, payment: input.paymentMethod });
  if (!plan && minOrder > 0 && chosen < minOrder) {
    throw new AppError(
      `Minimum order amount for delivery is ${restaurant.currency} ${minOrder.toFixed(
        2
      )}.`,
      400,
      "MIN_ORDER_NOT_MET"
    );
  }

  // Server-side delivery fee calculation (area-based, free threshold, or default)
  const areaFees = parseAreaFees(ds?.areaFees);
  const matchedArea = areaFees.find(
    (a) => a.area.toLowerCase() === input.area.trim().toLowerCase()
  );
  const baseFee = matchedArea ? matchedArea.fee : Number(ds?.defaultFee ?? 0);
  const freeThreshold = ds?.freeDeliveryThreshold
    ? Number(ds.freeDeliveryThreshold)
    : null;
  const standardFee =
    plan ? plan.fee : freeThreshold !== null && chosen >= freeThreshold ? 0 : baseFee;

  const fullAddress = [
    input.houseNumber,
    input.street,
    input.area,
    input.city,
    input.landmark && `near ${input.landmark}`,
  ]
    .map((s) => (s ?? "").trim())
    .filter(Boolean)
    .join(", ");

  const estimatedMinutes = plan?.minutes ?? ds?.estimatedMinutes ?? 35;
  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderId}))`;
    const repeated = await placedBefore(tx);
    if (repeated) return { ...repeated, repeated: true };
    const checkout = await priceBenefits(tx, {
      restaurantId: restaurant.id, timezone: restaurant.timezone, channel: "DELIVERY", customerId: customerProven, lines, deliveryFee: standardFee, choice: input,
    }, { lock: true });
    assertChosen(checkout, input.expectedDiscount);
    const { deliveryFee, discount } = checkout;
    const { taxAmount, totalAmount: billed } = billTotals(subtotal, discount, Number(restaurant.taxRate ?? 0), 0);
    const totalAmount = sumMoney([billed, deliveryFee]);
    if (input.expectedTotal !== undefined && Math.abs(input.expectedTotal - totalAmount) >= 0.01) {
      throw new AppError(`The total is now ${restaurant.currency} ${totalAmount.toFixed(2)}. Please check it and order again.`, 409, "PRICE_CHANGED");
    }
    if (plan) assertPayment(plan, input.paymentMethod, chosen, totalAmount);
    const customerId = verified?.customerId ?? await linkCustomer(tx, restaurant.id, { name: input.customerName, phone: input.customerPhone, email: input.customerEmail });

    const orderNumber = await issueOrderNumber(tx, restaurant.id, orderId);
    const order = await tx.order.create({
      data: {
        id: orderId,
        restaurantId: restaurant.id,
        tableId: null,
        customerId,
        orderNumber,
        orderType: "DELIVERY",
        deliveryAddress: fullAddress,
        deliveryPhone: input.customerPhone,
        deliveryFee,
        guestName: input.customerName,
        guestEmail: input.customerEmail || null,
        status: "PENDING_APPROVAL",
        subtotal,
        discountAmount: discount,
        taxAmount,
        totalAmount,
        notes: input.deliveryInstructions || null,
        items: {
          create: lines,
        },
      },
      include: {
        items: true,
      },
    });

    const delivery = await tx.delivery.create({
      data: {
        restaurantId: restaurant.id,
        orderId: order.id,
        deliveryCode: `DEL-${orderNumber.slice(4)}`,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryAddress: fullAddress,
        orderAmount: billed,
        deliveryFee,
        paymentMethod: input.paymentMethod as PaymentMethod,
        paymentStatus: "PENDING",
        status: "PENDING",
        estimatedMinutes,
        estimatedDeliveryAt: new Date(now.getTime() + estimatedMinutes * 60000),
        notes: input.deliveryInstructions || null,
        statusHistory: {
          create: {
            status: "PENDING",
            note: "Order placed online by customer",
          },
        },
      },
    });

    if (plan) {
      await attachPlan(tx, delivery, plan, {
        address: { houseNumber: input.houseNumber, street: input.street, area: input.area, city: input.city, landmark: input.landmark, instructions: input.deliveryInstructions }, charged: deliveryFee,
      }, CUSTOMER);
    }
    await holdBenefits(tx, order, customerProven, checkout);
    return { order, delivery, repeated: false };
  }, { timeout: 15_000, maxWait: 10_000 });
  if (created.repeated) return answer(created);
  const [taxAmount, deliveryFee, totalAmount, discountAmount] = [created.order.taxAmount, created.order.deliveryFee, created.order.totalAmount, created.order.discountAmount].map(Number);

  await recognize(
    restaurant.id,
    { contextType: "ORDER", contextId: created.order.id, orderId: created.order.id, deliveryId: created.delivery.id, channel: "ONLINE_DELIVERY", label: input.customerName },
    verified ? provenIdentity(verified) : { phone: input.customerPhone, email: input.customerEmail }
  );

  if (plan) deliverySoon(restaurant.id);

  if (restaurant.alertNewOrder) {
    inBackground("DELIVERY_ALERT", () => sendWhatsAppAlert(
      restaurant.id,
      `🛵 New Online Delivery Order at ${restaurant.name}\nOrder: ${created.order.orderNumber} (${created.delivery.deliveryCode})\nCustomer: ${input.customerName} (${input.customerPhone})\nAddress: ${fullAddress}\nTotal: ${restaurant.currency} ${totalAmount.toFixed(
        2
      )}`,
      restaurant.whatsappAlertPhone || undefined
    ));
  }

  if (input.customerEmail) {
    const appBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/+$/, "") || "";
    await sendOrderConfirmationEmail({
      restaurantId: restaurant.id,
      to: input.customerEmail,
      restaurantName: restaurant.name,
      currency: restaurant.currency,
      orderId: created.order.id,
      orderNumber: created.order.orderNumber,
      customerName: created.delivery.customerName,
      orderType: "DELIVERY",
      paymentMethod: created.delivery.paymentMethod,
      deliveryAddress: created.delivery.deliveryAddress,
      items: created.order.items.map((i) => ({
        name: i.nameSnapshot,
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
        totalPrice: Number(i.unitPrice) * i.quantity,
      })),
      subtotal,
      discountAmount,
      taxAmount,
      deliveryFee,
      totalAmount,
      trackingUrl: appBaseUrl
        ? `${appBaseUrl}/delivery/track/${created.order.id}`
        : null,
    });
  }

  return answer(created);
}

function summarize({ order, delivery }: { order: Prisma.OrderGetPayload<{ include: { items: true } }>; delivery: Delivery }) {
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    deliveryCode: delivery.deliveryCode,
    customerName: delivery.customerName,
    customerPhone: delivery.customerPhone,
    deliveryAddress: delivery.deliveryAddress,
    paymentMethod: delivery.paymentMethod,
    estimatedMinutes: delivery.estimatedMinutes,
    subtotal: Number(order.subtotal),
    discountAmount: Number(order.discountAmount),
    taxAmount: Number(order.taxAmount),
    deliveryFee: Number(order.deliveryFee),
    totalAmount: Number(order.totalAmount),
    items: order.items.map((i) => ({
      id: i.id,
      name: i.nameSnapshot,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
    })),
    trackingPath: `/delivery/track/${order.id}`,
  };
}

export const findOrderSchema = z.object({ number: z.string().trim().min(4, "Enter your order number.").max(40), phone: z.string().trim().min(6, "Enter the phone number you ordered with.").max(30) });

/** An order number alone is easy to guess, so the phone number must match too. */
export async function findOwnDelivery(slug: string, input: z.infer<typeof findOrderSchema>) {
  const same = { equals: normalizeOrderSearchQuery(input.number), mode: "insensitive" as const };
  const phone = normalizePhoneToE164(input.phone);
  const found = await prisma.delivery.findMany({ where: { restaurant: { slug, isActive: true }, OR: [{ deliveryCode: same }, { order: { orderNumber: same } }] }, select: { orderId: true, customerPhone: true }, take: 5 });
  const own = phone ? found.find((d) => (normalizePhoneToE164(d.customerPhone) ?? d.customerPhone) === phone) : undefined;
  if (!own) throw new NotFoundError("We could not find an order with this number and phone.");
  return { trackingPath: `/delivery/track/${own.orderId}` };
}

export async function getPublicDeliveryTracking(orderId: string) {
  const key = orderId.trim();
  if (!key) {
    throw new NotFoundError("Delivery order not found.");
  }

  const delivery = await prisma.delivery.findFirst({
    where: {
      orderId: key,
    },
    include: {
      restaurant: {
        select: {
          id: true,
          name: true,
          slug: true,
          phone: true,
          address: true,
          currency: true,
        },
      },
      order: {
        select: {
          id: true,
          orderNumber: true,
          status: true,
          subtotal: true,
          discountAmount: true,
          taxAmount: true,
          totalAmount: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              nameSnapshot: true,
              quantity: true,
              unitPrice: true,
            },
          },
        },
      },
      rider: {
        select: {
          name: true,
          phone: true,
          vehicleType: true,
        },
      },
      statusHistory: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          status: true,
          note: true,
          createdAt: true,
        },
      },
    },
  });

  if (!delivery) {
    throw new NotFoundError("Delivery order not found.");
  }

  return {
    restaurant: delivery.restaurant,
    delivery: {
      id: delivery.id,
      deliveryCode: delivery.deliveryCode,
      orderId: delivery.order.id,
      orderNumber: delivery.order.orderNumber,
      orderStatus: delivery.order.status,
      deliveryStatus: delivery.status,
      customerName: delivery.customerName,
      customerPhone: delivery.customerPhone,
      deliveryAddress: delivery.deliveryAddress,
      paymentMethod: delivery.paymentMethod,
      paymentStatus: delivery.paymentStatus,
      subtotal: Number(delivery.order.subtotal),
      discountAmount: Number(delivery.order.discountAmount),
      taxAmount: Number(delivery.order.taxAmount),
      deliveryFee: Number(delivery.deliveryFee),
      totalAmount: Number(delivery.order.totalAmount),
      estimatedMinutes: delivery.estimatedMinutes,
      estimatedDeliveryAt: delivery.estimatedDeliveryAt
        ? delivery.estimatedDeliveryAt.toISOString()
        : null,
      actualDeliveryAt: delivery.actualDeliveryAt
        ? delivery.actualDeliveryAt.toISOString()
        : null,
      createdAt: delivery.createdAt.toISOString(),
      rider: delivery.rider,
      items: delivery.order.items.map((i) => ({
        id: i.id,
        name: i.nameSnapshot,
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
      })),
      statusHistory: delivery.statusHistory.map((h) => ({
        id: h.id,
        status: h.status,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    },
  };
}
