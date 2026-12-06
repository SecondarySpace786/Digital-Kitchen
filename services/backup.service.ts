import { Prisma } from "@prisma/client";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const backupRestoreSchema = z.object({
  version: z.string().min(1),
  data: z.object({
    restaurant: z
      .object({
        name: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        phone: z.string().nullable().optional(),
        email: z.string().nullable().optional(),
        address: z.string().nullable().optional(),
        currency: z.string().min(1).optional(),
        timezone: z.string().min(1).optional(),
        wifiSsid: z.string().nullable().optional(),
        wifiPassword: z.string().nullable().optional(),
        taxRate: z.coerce.number().min(0).max(100).optional(),
        serviceChargeRate: z.coerce.number().min(0).max(100).optional(),
      })
      .optional(),
    kitchenStations: z
      .array(
        z.object({
          name: z.string().min(1),
          code: z.string().min(1),
          color: z.string().optional(),
          sortOrder: z.coerce.number().int().optional(),
          isActive: z.boolean().optional(),
        })
      )
      .optional(),
    tables: z
      .array(
        z.object({
          number: z.string().min(1),
          name: z.string().nullable().optional(),
          capacity: z.coerce.number().int().min(1).optional(),
          zone: z.string().optional(),
          isActive: z.boolean().optional(),
        })
      )
      .optional(),
    menuCategories: z
      .array(
        z.object({
          name: z.string().min(1),
          description: z.string().nullable().optional(),
          sortOrder: z.coerce.number().int().optional(),
          isActive: z.boolean().optional(),
        })
      )
      .optional(),
  }),
});

/**
 * Returns record counts for the restaurant workspace so the UI can preview backup size.
 */
export async function getBackupSummary(restaurantId: string) {
  const [
    tables,
    kitchenStations,
    menuCategories,
    menuItems,
    comboDeals,
    orders,
    payments,
    customers,
    reviews,
  ] = await Promise.all([
    prisma.table.count({ where: { restaurantId } }),
    prisma.kitchenStation.count({ where: { restaurantId } }),
    prisma.menuCategory.count({ where: { restaurantId } }),
    prisma.menuItem.count({ where: { restaurantId } }),
    prisma.comboDeal.count({ where: { restaurantId } }),
    prisma.order.count({ where: { restaurantId } }),
    prisma.payment.count({ where: { restaurantId } }),
    prisma.customer.count({ where: { restaurantId } }),
    prisma.review.count({ where: { restaurantId } }),
  ]);

  return {
    tables,
    kitchenStations,
    menuCategories,
    menuItems,
    comboDeals,
    orders,
    payments,
    customers,
    reviews,
  };
}

/**
 * Exports a complete JSON snapshot of all restaurant data (excluding password hashes).
 */
export async function exportRestaurantBackup(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });
  if (!restaurant) {
    throw new NotFoundError("Restaurant workspace not found.");
  }

  const [
    staff,
    kitchenStations,
    tables,
    menuCategories,
    menuItems,
    comboDeals,
    orders,
    payments,
    receipts,
    serviceRequests,
    customers,
    loyaltyTransactions,
    reviews,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { restaurantId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        assignedStationId: true,
        createdAt: true,
      },
    }),
    prisma.kitchenStation.findMany({ where: { restaurantId } }),
    prisma.table.findMany({ where: { restaurantId } }),
    prisma.menuCategory.findMany({
      where: { restaurantId },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.menuItem.findMany({
      where: { restaurantId },
      include: { variants: true, modifiers: true },
    }),
    prisma.comboDeal.findMany({
      where: { restaurantId },
      include: { items: true },
    }),
    prisma.order.findMany({
      where: { restaurantId },
      include: { items: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.digitalReceipt.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.serviceRequest.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.customer.findMany({ where: { restaurantId } }),
    prisma.loyaltyTransaction.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.review.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    restaurantSlug: restaurant.slug,
    counts: {
      staff: staff.length,
      kitchenStations: kitchenStations.length,
      tables: tables.length,
      menuCategories: menuCategories.length,
      menuItems: menuItems.length,
      comboDeals: comboDeals.length,
      orders: orders.length,
      payments: payments.length,
      receipts: receipts.length,
      serviceRequests: serviceRequests.length,
      customers: customers.length,
      loyaltyTransactions: loyaltyTransactions.length,
      reviews: reviews.length,
    },
    data: {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        description: restaurant.description,
        phone: restaurant.phone,
        email: restaurant.email,
        address: restaurant.address,
        currency: restaurant.currency,
        timezone: restaurant.timezone,
        wifiSsid: restaurant.wifiSsid,
        wifiPassword: restaurant.wifiPassword,
        taxRate: Number(restaurant.taxRate),
        serviceChargeRate: Number(restaurant.serviceChargeRate),
      },
      staff,
      kitchenStations,
      tables,
      menuCategories,
      menuItems,
      comboDeals,
      orders,
      payments,
      receipts,
      serviceRequests,
      customers,
      loyaltyTransactions,
      reviews,
    },
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Generates a CSV export of all orders & payments for spreadsheet/accounting backup.
 */
export async function exportOrdersCsv(restaurantId: string) {
  const orders = await prisma.order.findMany({
    where: { restaurantId },
    orderBy: { createdAt: "desc" },
    include: {
      table: { select: { number: true } },
      payments: { where: { status: "SUCCEEDED" } },
    },
  });

  const headers = [
    "OrderNumber",
    "Date",
    "Table",
    "GuestName",
    "GuestEmail",
    "Status",
    "Subtotal",
    "Discount",
    "Tax",
    "ServiceCharge",
    "Tip",
    "TotalAmount",
    "PaidAmount",
    "PaymentMethods",
  ];

  const rows = orders.map((order) => {
    const paidAmount = order.payments.reduce((s, p) => s + Number(p.amount), 0);
    const methods = order.payments.map((p) => p.method).join(" | ");
    return [
      order.orderNumber,
      order.createdAt.toISOString(),
      order.table?.number ?? "DELIVERY",
      order.guestName ?? "",
      order.guestEmail ?? "",
      order.status,
      Number(order.subtotal).toFixed(2),
      Number(order.discountAmount).toFixed(2),
      Number(order.taxAmount).toFixed(2),
      Number(order.serviceCharge).toFixed(2),
      Number(order.tipAmount).toFixed(2),
      Number(order.totalAmount).toFixed(2),
      paidAmount.toFixed(2),
      methods,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\n");
}

/**
 * Safely restores restaurant settings, kitchen stations, tables, and menu categories
 * from an exported JSON backup without violating existing foreign keys.
 */
export async function restoreRestaurantBackup(
  restaurantId: string,
  userId: string,
  payload: unknown
) {
  const parsed = backupRestoreSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(
      "Invalid backup file format. Please upload a valid TableOS JSON backup.",
      400,
      "INVALID_BACKUP_FILE"
    );
  }

  const { data } = parsed.data;
  let restoredStations = 0;
  let restoredTables = 0;
  let restoredCategories = 0;

  await prisma.$transaction(
    async (tx) => {
      if (data.restaurant) {
        await tx.restaurant.update({
          where: { id: restaurantId },
          data: {
            ...(data.restaurant.name ? { name: data.restaurant.name } : {}),
            ...(data.restaurant.description !== undefined
              ? { description: data.restaurant.description }
              : {}),
            ...(data.restaurant.phone !== undefined
              ? { phone: data.restaurant.phone }
              : {}),
            ...(data.restaurant.email !== undefined
              ? { email: data.restaurant.email }
              : {}),
            ...(data.restaurant.address !== undefined
              ? { address: data.restaurant.address }
              : {}),
            ...(data.restaurant.currency
              ? { currency: data.restaurant.currency }
              : {}),
            ...(data.restaurant.timezone
              ? { timezone: data.restaurant.timezone }
              : {}),
            ...(data.restaurant.wifiSsid !== undefined
              ? { wifiSsid: data.restaurant.wifiSsid }
              : {}),
            ...(data.restaurant.wifiPassword !== undefined
              ? { wifiPassword: data.restaurant.wifiPassword }
              : {}),
            ...(data.restaurant.taxRate !== undefined
              ? { taxRate: new Prisma.Decimal(data.restaurant.taxRate) }
              : {}),
            ...(data.restaurant.serviceChargeRate !== undefined
              ? {
                  serviceChargeRate: new Prisma.Decimal(
                    data.restaurant.serviceChargeRate
                  ),
                }
              : {}),
          },
        });
      }

      if (data.kitchenStations) {
        for (const st of data.kitchenStations) {
          await tx.kitchenStation.upsert({
            where: {
              restaurantId_code: {
                restaurantId,
                code: st.code,
              },
            },
            update: {
              name: st.name,
              color: st.color ?? "#f97316",
              sortOrder: st.sortOrder ?? 0,
              isActive: st.isActive ?? true,
            },
            create: {
              restaurantId,
              name: st.name,
              code: st.code,
              color: st.color ?? "#f97316",
              sortOrder: st.sortOrder ?? 0,
              isActive: st.isActive ?? true,
            },
          });
          restoredStations++;
        }
      }

      if (data.tables) {
        for (const tbl of data.tables) {
          await tx.table.upsert({
            where: {
              restaurantId_number: {
                restaurantId,
                number: tbl.number,
              },
            },
            update: {
              name: tbl.name ?? null,
              capacity: tbl.capacity ?? 4,
              zone: tbl.zone ?? "Main Hall",
              isActive: tbl.isActive ?? true,
            },
            create: {
              restaurantId,
              number: tbl.number,
              name: tbl.name ?? null,
              capacity: tbl.capacity ?? 4,
              zone: tbl.zone ?? "Main Hall",
              isActive: tbl.isActive ?? true,
            },
          });
          restoredTables++;
        }
      }

      if (data.menuCategories) {
        for (const cat of data.menuCategories) {
          const existing = await tx.menuCategory.findFirst({
            where: { restaurantId, name: cat.name },
          });
          if (existing) {
            await tx.menuCategory.update({
              where: { id: existing.id },
              data: {
                description: cat.description ?? null,
                sortOrder: cat.sortOrder ?? 0,
                isActive: cat.isActive ?? true,
              },
            });
          } else {
            await tx.menuCategory.create({
              data: {
                restaurantId,
                name: cat.name,
                description: cat.description ?? null,
                sortOrder: cat.sortOrder ?? 0,
                isActive: cat.isActive ?? true,
              },
            });
          }
          restoredCategories++;
        }
      }

      await recordStaffActivitySafe(tx, {
        restaurantId,
        userId,
        action: `Restored backup (${restoredStations} stations, ${restoredTables} tables, ${restoredCategories} categories)`,
        entityType: "Restaurant",
        entityId: restaurantId,
      });
    },
    { timeout: 20000, maxWait: 10000 }
  );

  return {
    restoredStations,
    restoredTables,
    restoredCategories,
  };
}
