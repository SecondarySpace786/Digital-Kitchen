import "server-only";
import { PaymentMethod, Prisma } from "@prisma/client";
import { isValidPhoneNumber, parsePhoneNumber } from "libphonenumber-js";
import { z } from "zod";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { sendOrderConfirmationEmail } from "@/lib/email";
import { isOnlinePaymentConfigured } from "@/lib/payments";
import { sendWhatsAppAlert } from "@/lib/whatsapp";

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

  const [categories, items] = await Promise.all([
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
  ]);

  const ds = restaurant.deliverySettings;
  const areaFees = parseAreaFees(ds?.areaFees);
  const onlinePaymentConfigured = isOnlinePaymentConfigured();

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

export const createPublicDeliveryOrderSchema = z.object({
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
  input: z.infer<typeof createPublicDeliveryOrderSchema>
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      currency: true,
      taxRate: true,
      whatsappAlertPhone: true,
      alertNewOrder: true,
      deliverySettings: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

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

  // Server-side menu & price lookup (never trust client-submitted prices)
  const itemIds = Array.from(new Set(input.items.map((i) => i.menuItemId)));
  const dbItems = await prisma.menuItem.findMany({
    where: {
      restaurantId: restaurant.id,
      id: { in: itemIds },
      isAvailable: true,
    },
    include: {
      variants: true,
      modifiers: true,
    },
  });
  const itemMap = new Map(dbItems.map((i) => [i.id, i]));

  let subtotal = 0;
  const orderItemsCreate: Prisma.OrderItemCreateWithoutOrderInput[] = [];

  for (const cartItem of input.items) {
    const dbItem = itemMap.get(cartItem.menuItemId);
    if (!dbItem) {
      throw new AppError(
        "One or more items in your cart are no longer available.",
        400,
        "ITEM_UNAVAILABLE"
      );
    }

    let unitPrice = Number(dbItem.basePrice);
    let selectedVariantJson: Prisma.InputJsonValue | undefined;
    if (cartItem.variantId) {
      const variant = dbItem.variants.find((v) => v.id === cartItem.variantId);
      if (variant) {
        unitPrice += Number(variant.priceDelta);
        selectedVariantJson = {
          id: variant.id,
          name: variant.name,
          priceDelta: Number(variant.priceDelta),
        };
      }
    }

    const selectedMods = dbItem.modifiers.filter((m) =>
      cartItem.modifierIds.includes(m.id)
    );
    for (const mod of selectedMods) {
      unitPrice += Number(mod.priceDelta);
    }
    const selectedModifiersJson: Prisma.InputJsonValue | undefined =
      selectedMods.length > 0
        ? selectedMods.map((m) => ({
            id: m.id,
            name: m.name,
            priceDelta: Number(m.priceDelta),
          }))
        : undefined;

    unitPrice = Math.max(0, Number(unitPrice.toFixed(2)));
    subtotal += unitPrice * cartItem.quantity;

    orderItemsCreate.push({
      menuItem: { connect: { id: dbItem.id } },
      ...(dbItem.kitchenStationId
        ? { kitchenStation: { connect: { id: dbItem.kitchenStationId } } }
        : {}),
      nameSnapshot: selectedVariantJson
        ? `${dbItem.name} (${
            (selectedVariantJson as { name: string }).name
          })`
        : dbItem.name,
      unitPrice,
      quantity: cartItem.quantity,
      ...(selectedVariantJson ? { selectedVariant: selectedVariantJson } : {}),
      ...(selectedModifiersJson
        ? { selectedModifiers: selectedModifiersJson }
        : {}),
      notes: cartItem.notes || null,
    });
  }

  subtotal = Number(subtotal.toFixed(2));
  const minOrder = Number(ds?.minOrderAmount ?? 0);
  if (minOrder > 0 && subtotal < minOrder) {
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
  const deliveryFee =
    freeThreshold !== null && subtotal >= freeThreshold ? 0 : baseFee;

  const taxRate = Number(restaurant.taxRate ?? 0);
  const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
  const totalAmount = Number((subtotal + taxAmount + deliveryFee).toFixed(2));

  const fullAddress = [
    input.houseNumber,
    input.street,
    input.area,
    input.city,
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");

  // Prevent accidental duplicate order submissions within 15 seconds
  const fifteenSecondsAgo = new Date(Date.now() - 15000);
  const recentDuplicate = await prisma.order.findFirst({
    where: {
      restaurantId: restaurant.id,
      orderType: "DELIVERY",
      deliveryPhone: input.customerPhone,
      totalAmount,
      createdAt: { gte: fifteenSecondsAgo },
    },
    select: { id: true, orderNumber: true },
  });
  if (recentDuplicate) {
    throw new ConflictError(
      `Order ${recentDuplicate.orderNumber} was just placed. Please wait a moment before submitting again.`
    );
  }

  const codeSuffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  const orderNumber = `ORD-${codeSuffix}`;
  const deliveryCode = `DEL-${codeSuffix}`;
  const estimatedMinutes = ds?.estimatedMinutes ?? 35;
  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    let customerId: string | null = null;
    if (input.customerEmail) {
      const cust = await tx.customer.upsert({
        where: {
          restaurantId_email: {
            restaurantId: restaurant.id,
            email: input.customerEmail,
          },
        },
        update: {
          name: input.customerName,
          phone: input.customerPhone,
          totalVisits: { increment: 1 },
        },
        create: {
          restaurantId: restaurant.id,
          email: input.customerEmail,
          name: input.customerName,
          phone: input.customerPhone,
          totalVisits: 1,
        },
      });
      customerId = cust.id;
    } else {
      const existingCust = await tx.customer.findFirst({
        where: { restaurantId: restaurant.id, phone: input.customerPhone },
        select: { id: true },
      });
      if (existingCust) {
        customerId = existingCust.id;
        await tx.customer.update({
          where: { id: existingCust.id },
          data: {
            name: input.customerName,
            totalVisits: { increment: 1 },
          },
        });
      } else {
        const cust = await tx.customer.create({
          data: {
            restaurantId: restaurant.id,
            name: input.customerName,
            phone: input.customerPhone,
            totalVisits: 1,
          },
        });
        customerId = cust.id;
      }
    }

    const order = await tx.order.create({
      data: {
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
        taxAmount,
        totalAmount,
        notes: input.deliveryInstructions || null,
        items: {
          create: orderItemsCreate,
        },
      },
      include: {
        items: {
          select: {
            id: true,
            nameSnapshot: true,
            quantity: true,
            unitPrice: true,
          },
        },
      },
    });

    const delivery = await tx.delivery.create({
      data: {
        restaurantId: restaurant.id,
        orderId: order.id,
        deliveryCode,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryAddress: fullAddress,
        orderAmount: subtotal + taxAmount,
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

    return { order, delivery };
  });

  if (restaurant.alertNewOrder) {
    void sendWhatsAppAlert(
      restaurant.id,
      `🛵 New Online Delivery Order at ${restaurant.name}\nOrder: ${orderNumber} (${deliveryCode})\nCustomer: ${input.customerName} (${input.customerPhone})\nAddress: ${fullAddress}\nTotal: ${restaurant.currency} ${totalAmount.toFixed(
        2
      )}`,
      restaurant.whatsappAlertPhone || undefined
    );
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
      taxAmount,
      deliveryFee,
      totalAmount,
      trackingUrl: appBaseUrl
        ? `${appBaseUrl}/delivery/track/${created.order.id}`
        : null,
    });
  }

  return {
    orderId: created.order.id,
    orderNumber: created.order.orderNumber,
    deliveryCode: created.delivery.deliveryCode,
    customerName: created.delivery.customerName,
    customerPhone: created.delivery.customerPhone,
    deliveryAddress: created.delivery.deliveryAddress,
    paymentMethod: created.delivery.paymentMethod,
    estimatedMinutes,
    subtotal,
    taxAmount,
    deliveryFee,
    totalAmount,
    items: created.order.items.map((i) => ({
      id: i.id,
      name: i.nameSnapshot,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
    })),
    trackingPath: `/delivery/track/${created.order.id}`,
  };
}

export async function getPublicDeliveryTracking(orderIdOrCode: string) {
  const key = orderIdOrCode.trim();
  if (!key) {
    throw new NotFoundError("Delivery order not found.");
  }

  const delivery = await prisma.delivery.findFirst({
    where: {
      OR: [
        { orderId: key },
        { id: key },
        { deliveryCode: { equals: key, mode: "insensitive" } },
        { order: { orderNumber: { equals: key, mode: "insensitive" } } },
      ],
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
