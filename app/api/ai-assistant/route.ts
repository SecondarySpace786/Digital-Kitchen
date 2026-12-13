import { connection, NextRequest, NextResponse } from "next/server";
import { isValidPhoneNumber, parsePhoneNumber } from "libphonenumber-js";
import QRCode from "qrcode";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { formatCurrency } from "@/lib/utils";
import {
  formatRestaurantTimings,
  isRestaurantOpenNow,
} from "@/lib/restaurant-hours";

const askSchema = z.object({
  question: z.string().trim().min(1).max(400),
});

function buildPhoneSearchVariants(raw: string): string[] {
  const digits = raw.replace(/\D/g, "");
  const variants = new Set<string>();
  const trimmed = raw.trim();
  if (trimmed) variants.add(trimmed);
  if (digits.length >= 6) {
    variants.add(digits);
    variants.add(digits.slice(-9));
  }
  try {
    if (trimmed.startsWith("+") && isValidPhoneNumber(trimmed)) {
      const parsed = parsePhoneNumber(trimmed);
      if (parsed?.number) variants.add(parsed.number);
    } else if (digits.length >= 9 && isValidPhoneNumber(digits, "PK")) {
      const parsed = parsePhoneNumber(digits, "PK");
      if (parsed?.number) variants.add(parsed.number);
    }
  } catch {
    // Ignore parse errors
  }
  return Array.from(variants).filter(Boolean);
}

function detectLang(q: string): "ur" | "ro" | "en" {
  if (/[\u0600-\u06FF]/.test(q)) return "ur";
  if (
    /\b(kya|kia|kitne|kitni|kitna|konsa|konsi|kaun|kon|dikhao|batao|banao|karo|chahiye|chye|khali|masroof|safai|aaj|kal|abhi|mera|meri|mere|hain|hai|nahi|ni|ho|hisab|kamai|reviews|tabsara)\b/i.test(
      q
    )
  ) {
    return "ro";
  }
  return "en";
}

async function generateQrDataUrl(url: string): Promise<string | undefined> {
  try {
    return await QRCode.toDataURL(url, { width: 240, margin: 2 });
  } catch {
    return undefined;
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession();
    const body = await request.json();
    const { question } = askSchema.parse(body);

    if (!session.restaurantId) {
      return NextResponse.json({
        reply:
          "Database workspace is currently disconnected. Connect PostgreSQL to view live sales, team, tables, and order insights.",
        metrics: [],
        details: [],
        action: { label: "Open Settings", href: "/dashboard/settings" },
      });
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sevenDaysAgo = new Date(startOfDay);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      restaurant,
      todayPaymentsAgg,
      todayOrdersCount,
      pendingOrders,
      preparingOrders,
      readyOrders,
      openRequests,
      tablesList,
      staffList,
      kitchenStations,
      menuCount,
      comboCount,
      customersCount,
      repeatCustomersCount,
      activeBookingsCount,
      waitlistCount,
      topOrderItems,
    ] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: {
          name: true,
          currency: true,
          slug: true,
          openingTime: true,
          closingTime: true,
          openingDays: true,
        },
      }),
      prisma.payment.aggregate({
        where: {
          restaurantId: session.restaurantId,
          status: "SUCCEEDED",
          createdAt: { gte: startOfDay },
        },
        _sum: { totalPaid: true, tipAmount: true },
        _count: { id: true },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: { not: "CANCELLED" },
          createdAt: { gte: startOfDay },
        },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: "PENDING_APPROVAL",
        },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["APPROVED", "PREPARING"] },
        },
      }),
      prisma.order.count({
        where: { restaurantId: session.restaurantId, status: "READY" },
      }),
      prisma.serviceRequest.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
        },
      }),
      prisma.table.findMany({
        where: { restaurantId: session.restaurantId, isActive: true },
        orderBy: { number: "asc" },
        select: {
          number: true,
          zone: true,
          capacity: true,
          status: true,
          qrCodeToken: true,
          assignedWaiter: { select: { name: true, phone: true } },
        },
      }),
      prisma.user.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: [{ role: "asc" }, { name: "asc" }],
        select: {
          name: true,
          role: true,
          phone: true,
          isActive: true,
          assignedStation: { select: { name: true } },
          assignedTables: {
            where: { isActive: true },
            select: { number: true },
          },
        },
      }),
      prisma.kitchenStation.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: { sortOrder: "asc" },
        select: { name: true, code: true, isActive: true },
      }),
      prisma.menuItem.count({
        where: { restaurantId: session.restaurantId, isAvailable: true },
      }),
      prisma.comboDeal.count({
        where: { restaurantId: session.restaurantId, isActive: true },
      }),
      prisma.customer.count({
        where: { restaurantId: session.restaurantId },
      }),
      prisma.customer.count({
        where: { restaurantId: session.restaurantId, totalVisits: { gte: 2 } },
      }),
      prisma.tableBooking.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["WAITING", "CONFIRMED", "READY"] },
        },
      }),
      prisma.tableBooking.count({
        where: {
          restaurantId: session.restaurantId,
          type: "WAITLIST",
          status: { in: ["WAITING", "READY"] },
        },
      }),
      prisma.orderItem.groupBy({
        by: ["nameSnapshot"],
        where: {
          order: {
            restaurantId: session.restaurantId,
            status: { not: "CANCELLED" },
            createdAt: { gte: sevenDaysAgo },
          },
        },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: 4,
      }),
    ]);

    const currency = restaurant?.currency ?? "USD";
    const todayRevenue = Number(todayPaymentsAgg._sum.totalPaid ?? 0);
    const todayTips = Number(todayPaymentsAgg._sum.tipAmount ?? 0);
    const totalTables = tablesList.length;
    const occupiedTables = tablesList.filter(
      (t) => t.status === "OCCUPIED"
    ).length;
    const qrActiveTables = tablesList.filter((t) =>
      Boolean(t.qrCodeToken)
    ).length;
    const q = question.toLowerCase();
    const lang = detectLang(question);
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/+$/, "") ||
      request.nextUrl.origin;

    // 0A-0. Direct Delivery Code Lookup (e.g., DLV-1234 or delivery queries in EN/Urdu/Roman Urdu)
    const dlvMatch = question.match(/#?(dlv-[a-z0-9-]+)/i);
    if (dlvMatch) {
      const code = dlvMatch[1].toUpperCase();
      const delivery = await prisma.delivery.findFirst({
        where: {
          restaurantId: session.restaurantId,
          deliveryCode: { equals: code, mode: "insensitive" },
        },
        include: {
          order: { select: { orderNumber: true, totalAmount: true, status: true } },
          rider: { select: { name: true, phone: true, riderCode: true } },
        },
      });
      if (delivery) {
        return NextResponse.json({
          reply: `Delivery ${delivery.deliveryCode} (Order ${delivery.order.orderNumber}) — Status: ${delivery.status.replaceAll("_", " ")}\nCustomer: ${delivery.customerName} (${delivery.customerPhone})\nAddress: ${delivery.deliveryAddress}${
            delivery.rider
              ? `\nRider: ${delivery.rider.name} (${delivery.rider.phone})`
              : "\nRider: Not assigned yet"
          }`,
          metrics: [
            { label: "Delivery Code", value: delivery.deliveryCode },
            { label: "Order #", value: delivery.order.orderNumber },
            { label: "Total", value: formatCurrency(Number(delivery.order.totalAmount), currency) },
            { label: "Payment", value: `${delivery.paymentMethod} (${delivery.paymentStatus})` },
          ],
          action: { label: "Open Delivery Manager", href: "/dashboard/delivery" },
        });
      }
    }

    if (
      /\b(delivery|deliveries|rider|riders|dispatch|dlv|parcel)\b/.test(q) ||
      /ڈلیوری|رائیڈر|رائڈر/.test(question)
    ) {
      const recentDeliveries = await prisma.delivery.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: {
          order: { select: { orderNumber: true, totalAmount: true } },
          rider: { select: { name: true } },
        },
      });
      const activeDeliv = recentDeliveries.filter(
        (d) => !["DELIVERED", "CANCELLED", "FAILED"].includes(d.status)
      ).length;
      const wantsQr = /\b(qr|link|url|code|menu)\b/.test(q);
      const deliveryLink = restaurant?.slug
        ? `${origin}/delivery/${restaurant.slug}`
        : undefined;
      const qrDataUrl =
        wantsQr && deliveryLink
          ? await generateQrDataUrl(deliveryLink)
          : undefined;
      return NextResponse.json({
        reply:
          lang === "ro"
            ? `Delivery summary: ${recentDeliveries.length} recent delivery orders hain (${activeDeliv} active).`
            : lang === "ur"
            ? `ڈلیوری خلاصہ: حالیہ ${recentDeliveries.length} ڈلیوری آرڈرز ہیں (${activeDeliv} فعال)۔`
            : `Delivery summary: ${recentDeliveries.length} recent delivery order(s) (${activeDeliv} active).`,
        metrics: [
          { label: "Recent Deliveries", value: String(recentDeliveries.length) },
          { label: "Active Dispatches", value: String(activeDeliv) },
        ],
        details: recentDeliveries.map((d) => ({
          title: `${d.deliveryCode} · ${d.order.orderNumber}`,
          badge: d.status.replaceAll("_", " "),
          subtitle: `${d.customerName} · ${formatCurrency(Number(d.order.totalAmount), currency)}${
            d.rider ? ` · Rider: ${d.rider.name}` : ""
          }`,
        })),
        ...(qrDataUrl
          ? {
              qrDataUrl,
              qrLink: deliveryLink,
              qrLabel: "Online Delivery QR Code",
            }
          : {}),
        action: { label: "Open Delivery Manager", href: "/dashboard/delivery" },
      });
    }

    // 0A. Direct Order Number Lookup (e.g., ORD-ACQ7WK, #ORD-ACQ7WK)
    const orderNumMatch = question.match(/#?(ord-[a-z0-9-]+)/i);
    if (orderNumMatch) {
      const orderCode = orderNumMatch[1].toUpperCase();
      let order = await prisma.order.findFirst({
        where: {
          restaurantId: session.restaurantId,
          orderNumber: { equals: orderCode, mode: "insensitive" },
        },
        include: {
          table: { select: { number: true, zone: true } },
          customer: {
            select: {
              name: true,
              phone: true,
              email: true,
              loyaltyPoints: true,
              totalVisits: true,
            },
          },
          items: {
            select: {
              nameSnapshot: true,
              quantity: true,
              unitPrice: true,
              status: true,
              notes: true,
            },
          },
          payments: {
            where: { status: "SUCCEEDED" },
            select: { totalPaid: true, tipAmount: true, method: true },
          },
        },
      });

      if (!order) {
        order = await prisma.order.findFirst({
          where: {
            restaurantId: session.restaurantId,
            orderNumber: { contains: orderCode, mode: "insensitive" },
          },
          orderBy: { createdAt: "desc" },
          include: {
            table: { select: { number: true, zone: true } },
            customer: {
              select: {
                name: true,
                phone: true,
                email: true,
                loyaltyPoints: true,
                totalVisits: true,
              },
            },
            items: {
              select: {
                nameSnapshot: true,
                quantity: true,
                unitPrice: true,
                status: true,
                notes: true,
              },
            },
            payments: {
              where: { status: "SUCCEEDED" },
              select: { totalPaid: true, tipAmount: true, method: true },
            },
          },
        });
      }

      if (!order) {
        return NextResponse.json({
          reply: `No order found matching "${orderCode}" in ${restaurant?.name ?? "this restaurant"}.`,
          metrics: [],
          details: [],
          action: { label: "Open Live Orders", href: "/dashboard/orders" },
        });
      }

      const totalAmount = Number(order.totalAmount);
      const paidAmount = order.payments.reduce(
        (sum, p) => sum + Number(p.totalPaid),
        0
      );
      const dueAmount = Math.max(0, totalAmount - paidAmount);
      const guestDisplay =
        order.guestName ?? order.customer?.name ?? "Walk-in Guest";
      const contactParts = [
        order.customer?.phone,
        order.guestEmail ?? order.customer?.email,
      ].filter(Boolean);
      const paymentMethods = Array.from(
        new Set(order.payments.map((p) => p.method))
      ).join(", ");

      const tableLabel = order.table
        ? `Table ${order.table.number} (${order.table.zone})`
        : "Delivery Order";
      return NextResponse.json({
        reply: `Order ${order.orderNumber} (${order.status}) — ${tableLabel}.\nGuest: ${guestDisplay}${
          contactParts.length > 0 ? ` (${contactParts.join(" · ")})` : ""
        }\nPlaced: ${order.createdAt.toLocaleString()}${
          paymentMethods ? ` · Paid via ${paymentMethods}` : ""
        }${order.notes ? `\nOrder Note: ${order.notes}` : ""}`,
        metrics: [
          { label: "Order Status", value: order.status },
          { label: "Table / Type", value: tableLabel },
          { label: "Total Bill", value: formatCurrency(totalAmount, currency) },
          {
            label: dueAmount > 0 ? "Balance Due" : "Paid Total",
            value:
              dueAmount > 0
                ? formatCurrency(dueAmount, currency)
                : formatCurrency(paidAmount, currency),
          },
        ],
        details: order.items.map((item) => ({
          title: `${item.quantity}x ${item.nameSnapshot}`,
          badge: item.status,
          subtitle: `${formatCurrency(
            Number(item.unitPrice) * item.quantity,
            currency
          )}${item.notes ? ` · ${item.notes}` : ""}`,
        })),
        action: { label: "Open Live Orders", href: "/dashboard/orders" },
      });
    }

    // Helper for Customer / Order / Booking lookup by Name, Phone, or Email
    const runEntityLookup = async (rawSearch: string) => {
      const emailMatch = rawSearch.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
      const phoneMatch = rawSearch.match(/\+?\d[\d\s()-]{5,}/);
      const cleanedTerm = rawSearch
        .replace(
          /\b(find|search|lookup|look up|details|detail|about|for|of|show|get|check|customer|guest|order|orders|booking|bookings|phone|number|no|num|email|mail|name|status|ki|ka|ke|sy|se|batao|dikhao|kon|hai)\b/gi,
          " "
        )
        .replace(/\s+/g, " ")
        .trim();

      const searchTerm =
        emailMatch?.[0] ?? phoneMatch?.[0]?.trim() ?? cleanedTerm;
      if (!searchTerm || searchTerm.length < 2) {
        return null;
      }

      const phoneVariants = phoneMatch
        ? buildPhoneSearchVariants(phoneMatch[0])
        : /\d{6,}/.test(searchTerm)
        ? buildPhoneSearchVariants(searchTerm)
        : [];

      const [matchedCustomers, matchedOrders, matchedBookings] =
        await Promise.all([
          prisma.customer.findMany({
            where: {
              restaurantId: session.restaurantId!,
              OR: [
                { name: { contains: searchTerm, mode: "insensitive" } },
                { email: { contains: searchTerm, mode: "insensitive" } },
                ...phoneVariants.map((pv) => ({
                  phone: { contains: pv, mode: "insensitive" as const },
                })),
              ],
            },
            orderBy: { updatedAt: "desc" },
            take: 6,
          }),
          prisma.order.findMany({
            where: {
              restaurantId: session.restaurantId!,
              OR: [
                { orderNumber: { contains: searchTerm, mode: "insensitive" } },
                { guestName: { contains: searchTerm, mode: "insensitive" } },
                { guestEmail: { contains: searchTerm, mode: "insensitive" } },
                {
                  customer: {
                    OR: [
                      { name: { contains: searchTerm, mode: "insensitive" } },
                      { email: { contains: searchTerm, mode: "insensitive" } },
                      ...phoneVariants.map((pv) => ({
                        phone: { contains: pv, mode: "insensitive" as const },
                      })),
                    ],
                  },
                },
              ],
            },
            orderBy: { createdAt: "desc" },
            take: 8,
            include: {
              table: { select: { number: true } },
              items: { select: { quantity: true } },
            },
          }),
          prisma.tableBooking.findMany({
            where: {
              restaurantId: session.restaurantId!,
              OR: [
                { guestName: { contains: searchTerm, mode: "insensitive" } },
                { guestEmail: { contains: searchTerm, mode: "insensitive" } },
                ...phoneVariants.map((pv) => ({
                  guestPhone: { contains: pv, mode: "insensitive" as const },
                })),
              ],
            },
            orderBy: { createdAt: "desc" },
            take: 6,
          }),
        ]);

      if (
        matchedCustomers.length === 0 &&
        matchedOrders.length === 0 &&
        matchedBookings.length === 0
      ) {
        return NextResponse.json({
          reply: `No customer, order, or booking records found matching "${searchTerm}".`,
          metrics: [],
          details: [],
          action: { label: "Open Customers", href: "/dashboard/customers" },
        });
      }

      const details: Array<{ title: string; badge: string; subtitle: string }> =
        [];

      for (const c of matchedCustomers) {
        details.push({
          title: `Customer: ${c.name ?? "Unnamed Guest"}`,
          badge: `${c.totalVisits} visits · ${c.loyaltyPoints} pts`,
          subtitle: [c.phone, c.email].filter(Boolean).join(" · ") || "No contact info",
        });
      }

      for (const o of matchedOrders) {
        const itemQty = o.items.reduce((s, i) => s + i.quantity, 0);
        details.push({
          title: `${o.orderNumber} · ${
            o.table ? `Table ${o.table.number}` : "Delivery"
          }`,
          badge: o.status,
          subtitle: `${o.guestName ?? "Guest"} · ${itemQty} item(s) · ${formatCurrency(
            Number(o.totalAmount),
            currency
          )} · ${o.createdAt.toLocaleDateString()}`,
        });
      }

      for (const b of matchedBookings) {
        details.push({
          title: `${b.type}: ${b.guestName} (${b.partySize} ppl)`,
          badge: b.status,
          subtitle: `${b.guestPhone}${
            b.tableNumber ? ` · Table ${b.tableNumber}` : ""
          }${b.guestEmail ? ` · ${b.guestEmail}` : ""}`,
        });
      }

      const primaryCustomer = matchedCustomers[0];
      return NextResponse.json({
        reply: `Search results for "${searchTerm}": found ${matchedCustomers.length} customer(s), ${matchedOrders.length} order(s), and ${matchedBookings.length} booking(s).`,
        metrics: [
          { label: "Customers", value: String(matchedCustomers.length) },
          { label: "Orders", value: String(matchedOrders.length) },
          { label: "Bookings", value: String(matchedBookings.length) },
          ...(primaryCustomer
            ? [
                {
                  label: "Loyalty Points",
                  value: `${primaryCustomer.loyaltyPoints} pts`,
                },
              ]
            : []),
        ],
        details: details.slice(0, 12),
        action:
          matchedCustomers.length > 0
            ? { label: "Open Customers", href: "/dashboard/customers" }
            : matchedOrders.length > 0
            ? { label: "Open Live Orders", href: "/dashboard/orders" }
            : { label: "Open Bookings", href: "/dashboard/bookings" },
      });
    };

    // 0B. Direct Email or Phone Lookup
    if (
      /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(question) ||
      /\+?\d[\d\s()-]{6,}/.test(question)
    ) {
      const lookupRes = await runEntityLookup(question);
      if (lookupRes) return lookupRes;
    }

    // 1. Team & Staff Roles
    if (
      /\b(team|staff|member|members|role|roles|kaun|kon|employee|worker|waiter|chef|manager|cashier|add staff)\b/.test(
        q
      ) ||
      /اسٹاف|ویٹر|ملازم|ٹیم/.test(question)
    ) {
      const activeStaff = staffList.filter((s) => s.isActive).length;
      return NextResponse.json({
        reply:
          lang === "ro"
            ? `Aapki team mein ${staffList.length} members hain (${activeStaff} active). Naya staff add karne ke liye Team & Roles mein "Add Staff Member" par click karke MANAGER, WAITER, KITCHEN, ya CASHIER role select karein.`
            : lang === "ur"
            ? `آپ کی ٹیم میں ${staffList.length} ارکان ہیں (${activeStaff} فعال)۔ نیا عملہ شامل کرنے کے لیے Team & Roles میں جا کر کردار منتخب کریں۔`
            : `Your team has ${staffList.length} member(s) (${activeStaff} active). To add a new member, open Team & Roles → Add Staff Member and assign MANAGER, WAITER, KITCHEN, or CASHIER.`,
        metrics: [
          { label: "Total Team", value: String(staffList.length) },
          { label: "Active Accounts", value: String(activeStaff) },
        ],
        details: staffList.map((s) => ({
          title: `${s.name}${s.phone ? ` (${s.phone})` : ""}`,
          badge: s.role,
          subtitle: [
            s.assignedStation ? `Station: ${s.assignedStation.name}` : null,
            s.assignedTables.length > 0
              ? `Tables: ${s.assignedTables.map((t) => t.number).join(", ")}`
              : null,
            s.isActive ? "Active" : "Inactive",
          ]
            .filter(Boolean)
            .join(" · "),
        })),
        action: { label: "Manage Team & Roles", href: "/dashboard/staff" },
      });
    }

    // 2. Specific Table Lookup & QR Generation (e.g. T-09, VIP-1) + All Tables
    const specificTableMatch = question.match(/\b((?:t|vip)[-\s]?\d{1,3})\b/i);
    if (specificTableMatch) {
      const rawToken = specificTableMatch[1].toUpperCase().replace(/\s+/g, "-");
      const normalizedAlt = rawToken.includes("-")
        ? rawToken
        : rawToken.replace(/^([A-Z]+)(\d+)$/, "$1-$2");
      const matched = tablesList.find(
        (t) =>
          t.number.toUpperCase() === rawToken ||
          t.number.toUpperCase() === normalizedAlt ||
          t.number.toUpperCase().replace("-", "") === rawToken.replace("-", "")
      );
      if (matched) {
        const tableLink = restaurant?.slug
          ? `${origin}/r/${restaurant.slug}/t/${matched.qrCodeToken}`
          : undefined;
        const qrDataUrl = tableLink
          ? await generateQrDataUrl(tableLink)
          : undefined;
        return NextResponse.json({
          reply: `Table ${matched.number} (${matched.zone}, ${matched.capacity} seats) is currently ${matched.status.replaceAll("_", " ")}.${
            matched.assignedWaiter
              ? ` Assigned waiter: ${matched.assignedWaiter.name}.`
              : ""
          }`,
          metrics: [
            { label: "Table", value: matched.number },
            { label: "Status", value: matched.status.replaceAll("_", " ") },
            { label: "Zone", value: matched.zone },
            { label: "Capacity", value: `${matched.capacity} seats` },
          ],
          ...(qrDataUrl
            ? {
                qrDataUrl,
                qrLink: tableLink,
                qrLabel: `Table ${matched.number} QR Code`,
              }
            : {}),
          action: { label: "Open Tables & QR", href: "/dashboard/tables" },
        });
      }
    }

    if (
      /\b(qr|table|tables|seat|seating|khali|occupied|available|cleaning|reserved|zone|laga)\b/.test(
        q
      ) ||
      /میز|ٹیبل|کیو آر/.test(question)
    ) {
      const availableCount = tablesList.filter(
        (t) => t.status === "AVAILABLE"
      ).length;
      const cleaningCount = tablesList.filter(
        (t) => t.status === "NEEDS_CLEANING"
      ).length;
      const reservedCount = tablesList.filter(
        (t) => t.status === "RESERVED"
      ).length;
      return NextResponse.json({
        reply:
          lang === "ro"
            ? `Total ${totalTables} tables hain: ${availableCount} available, ${occupiedTables} occupied, ${cleaningCount} cleaning, ${reservedCount} reserved. Kisi specific table ka QR chahiye toh uska number likhein (jaise T-01 ya VIP-1).`
            : lang === "ur"
            ? `کل ${totalTables} میزیں ہیں: ${availableCount} دستیاب، ${occupiedTables} مصروف، ${cleaningCount} صفائی، ${reservedCount} ریزرو۔`
            : `You have ${totalTables} active tables: ${availableCount} available, ${occupiedTables} occupied, ${cleaningCount} cleaning, and ${reservedCount} reserved. Ask for any table number (e.g. "T-01 QR") to generate its QR code.`,
        metrics: [
          { label: "Tables with QR", value: `${qrActiveTables}/${totalTables}` },
          { label: "Available", value: String(availableCount) },
          { label: "Occupied", value: String(occupiedTables) },
          { label: "Cleaning / Reserved", value: `${cleaningCount} / ${reservedCount}` },
        ],
        details: tablesList.slice(0, 12).map((t) => ({
          title: `Table ${t.number} (${t.zone})`,
          badge: t.status.replaceAll("_", " "),
          subtitle: `${t.capacity} seats${
            t.assignedWaiter ? ` · Waiter: ${t.assignedWaiter.name}` : ""
          }`,
        })),
        action: { label: "Open Tables & QR", href: "/dashboard/tables" },
      });
    }

    // 3. Kitchen Stations & KDS
    if (/\b(station|stations|kds|grill|bar)\b/.test(q)) {
      return NextResponse.json({
        reply: `There are ${kitchenStations.length} kitchen station(s) configured, with ${preparingOrders} order(s) currently preparing:`,
        metrics: [
          { label: "Stations", value: String(kitchenStations.length) },
          { label: "In Kitchen", value: String(preparingOrders) },
          { label: "Ready", value: String(readyOrders) },
        ],
        details: kitchenStations.map((st) => ({
          title: st.name,
          badge: st.code,
          subtitle: st.isActive ? "Active Station" : "Inactive",
        })),
        action: { label: "Open Kitchen Display", href: "/dashboard/kitchen" },
      });
    }

    // 4. Sales / Revenue / Z-Report
    if (
      /\b(sale|sales|revenue|kamai|earning|income|z-report|payment|paisa|today)\b/.test(
        q
      )
    ) {
      return NextResponse.json({
        reply: `Today's collected revenue for ${restaurant?.name ?? "your restaurant"} is ${formatCurrency(todayRevenue, currency)} across ${todayOrdersCount} order(s).`,
        metrics: [
          {
            label: "Today's Revenue",
            value: formatCurrency(todayRevenue, currency),
          },
          { label: "Orders Today", value: String(todayOrdersCount) },
          { label: "Tips Collected", value: formatCurrency(todayTips, currency) },
          {
            label: "Payments Count",
            value: String(todayPaymentsAgg._count.id),
          },
        ],
        action: { label: "Open Payments", href: "/dashboard/payments" },
      });
    }

    // 5. Orders / Pending Approval
    if (/\b(order|orders|pending|cook|ready|approve)\b/.test(q)) {
      return NextResponse.json({
        reply: `Currently ${pendingOrders} order(s) are awaiting approval, ${preparingOrders} are in the kitchen, and ${readyOrders} are ready to serve.`,
        metrics: [
          { label: "Pending Approval", value: String(pendingOrders) },
          { label: "In Kitchen", value: String(preparingOrders) },
          { label: "Ready to Serve", value: String(readyOrders) },
          { label: "Orders Today", value: String(todayOrdersCount) },
        ],
        action: { label: "Open Live Orders", href: "/dashboard/orders" },
      });
    }

    // 6. Alerts / Floor Map
    if (/\b(alert|alerts|call|floor|service)\b/.test(q)) {
      return NextResponse.json({
        reply: `${occupiedTables}/${totalTables} tables are currently occupied with ${openRequests} active customer assistance alert(s).`,
        metrics: [
          { label: "Occupied Tables", value: `${occupiedTables}/${totalTables}` },
          { label: "Open Alerts", value: String(openRequests) },
          { label: "Ready Orders", value: String(readyOrders) },
        ],
        action: { label: "Open Floor Map", href: "/dashboard/floor-map" },
      });
    }

    // 7. Top Dishes / Menu
    if (/\b(dish|dishes|top|best|popular|selling|menu|combo|combos|bik)\b/.test(q)) {
      return NextResponse.json({
        reply: `Your menu has ${menuCount} available dish(es) and ${comboCount} active combo(s). Top sellers over the last 7 days:`,
        metrics: [
          { label: "Available Dishes", value: String(menuCount) },
          { label: "Active Combos", value: String(comboCount) },
        ],
        details: topOrderItems.map((t) => ({
          title: t.nameSnapshot,
          badge: `${t._sum.quantity ?? 0} sold`,
          subtitle: "Top seller (7 days)",
        })),
        action: { label: "Open Menu Manager", href: "/dashboard/menu" },
      });
    }

    // 7B. Menu Stock Status (In-Stock vs Out-of-Stock)
    if (
      /\b(stock|out of stock|in stock|unavailable|khatam)\b/.test(q) ||
      /اسٹاک|ختم/.test(question)
    ) {
      const outOfStockItems = await prisma.menuItem.findMany({
        where: { restaurantId: session.restaurantId, isAvailable: false },
        select: { name: true, category: { select: { name: true } } },
        take: 10,
      });
      const outCount = await prisma.menuItem.count({
        where: { restaurantId: session.restaurantId, isAvailable: false },
      });
      return NextResponse.json({
        reply: `Menu stock status: ${menuCount} dish(es) are in stock and ${outCount} dish(es) are currently marked out of stock.`,
        metrics: [
          { label: "In Stock", value: String(menuCount) },
          { label: "Out of Stock", value: String(outCount) },
        ],
        details: outOfStockItems.map((i) => ({
          title: i.name,
          badge: "Out of Stock",
          subtitle: i.category.name,
        })),
        action: { label: "Manage Menu Stock", href: "/dashboard/menu" },
      });
    }

    // 8. Customers / Repeat Visits
    if (/\b(customer|customers|guest|repeat|visit|visits|loyalty|points)\b/.test(q)) {
      return NextResponse.json({
        reply: `You have ${customersCount} registered customer(s), including ${repeatCustomersCount} repeat visitor(s) with 2+ visits.`,
        metrics: [
          { label: "Total Customers", value: String(customersCount) },
          { label: "Repeat Visitors", value: String(repeatCustomersCount) },
        ],
        action: { label: "Open Customers", href: "/dashboard/customers" },
      });
    }

    // 9. Bookings & Waitlist + Booking QR
    if (
      /\b(book|booking|bookings|waitlist|reserve|reservation|queue)\b/.test(q) ||
      /بکنگ|ویٹ لسٹ/.test(question)
    ) {
      const bookingLink = restaurant?.slug
        ? `${origin}/book/${restaurant.slug}`
        : undefined;
      const qrDataUrl = bookingLink
        ? await generateQrDataUrl(bookingLink)
        : undefined;
      return NextResponse.json({
        reply: `There are ${activeBookingsCount} active booking/waitlist entries, with ${waitlistCount} party/parties currently in the live waitlist.`,
        metrics: [
          { label: "Active Bookings", value: String(activeBookingsCount) },
          { label: "Live Waitlist", value: String(waitlistCount) },
        ],
        ...(qrDataUrl
          ? {
              qrDataUrl,
              qrLink: bookingLink,
              qrLabel: "Booking & Waitlist QR",
            }
          : {}),
        action: { label: "Open Bookings", href: "/dashboard/bookings" },
      });
    }

    // 9A. Guest Reviews & Feedback + Reviews QR
    if (
      /\b(review|reviews|rating|ratings|feedback|tabsara)\b/.test(q) ||
      /ریویو|تبصرہ/.test(question)
    ) {
      const reviewAgg = await prisma.review.aggregate({
        where: { restaurantId: session.restaurantId },
        _avg: { rating: true },
        _count: { id: true },
      });
      const avgRating = reviewAgg._avg.rating
        ? Number(reviewAgg._avg.rating).toFixed(1)
        : "—";
      const reviewLink = restaurant?.slug
        ? `${origin}/reviews/${restaurant.slug}`
        : undefined;
      const qrDataUrl = reviewLink
        ? await generateQrDataUrl(reviewLink)
        : undefined;
      return NextResponse.json({
        reply: `Guest feedback summary: ${reviewAgg._count.id} total review(s) with an average rating of ${avgRating} / 5.`,
        metrics: [
          { label: "Average Rating", value: String(avgRating) },
          { label: "Total Reviews", value: String(reviewAgg._count.id) },
        ],
        ...(qrDataUrl
          ? {
              qrDataUrl,
              qrLink: reviewLink,
              qrLabel: "Guest Reviews QR",
            }
          : {}),
        action: { label: "Open Guest Reviews", href: "/dashboard/reviews" },
      });
    }

    // 9B. Restaurant Timings / Opening Hours
    if (/\b(timing|timings|hours|open|opening|close|closing|schedule|waqt)\b/.test(q)) {
      const timingsText = restaurant
        ? formatRestaurantTimings(restaurant)
        : null;
      const openNow = restaurant
        ? isRestaurantOpenNow(restaurant.openingTime, restaurant.closingTime)
        : null;
      return NextResponse.json({
        reply: timingsText
          ? `${restaurant?.name ?? "Your restaurant"} operating hours: ${timingsText}${
              openNow !== null ? ` (Currently ${openNow ? "OPEN" : "CLOSED"})` : ""
            }.`
          : "Restaurant timings are not configured yet. You can set them in Settings.",
        metrics: [
          {
            label: "Status",
            value: openNow === null ? "Not Set" : openNow ? "Open Now" : "Closed",
          },
          {
            label: "Open Days",
            value: restaurant?.openingDays ?? "Mon - Sun",
          },
        ],
        action: { label: "Edit Timings in Settings", href: "/dashboard/settings" },
      });
    }

    // 10. Fallback Customer / Guest / Order Lookup by Name
    const nameLookupRes = await runEntityLookup(question);
    if (nameLookupRes) return nameLookupRes;

    // 11. Explicit Overview / Summary intent
    if (
      /\b(overview|summary|dashboard|report|status|hisab|aaj)\b/.test(q) ||
      /خلاصہ|ڈیش بورڈ/.test(question)
    ) {
      return NextResponse.json({
        reply: `Live workspace overview for ${restaurant?.name ?? "your restaurant"}:`,
        metrics: [
          {
            label: "Today's Revenue",
            value: formatCurrency(todayRevenue, currency),
          },
          { label: "Pending Orders", value: String(pendingOrders) },
          { label: "Tables & QR", value: `${qrActiveTables}/${totalTables}` },
          { label: "Team Members", value: String(staffList.length) },
        ],
        details: [],
        action: { label: "View Overview", href: "/dashboard" },
      });
    }

    // 12. Polite Out-of-Scope Fallback
    return NextResponse.json({
      reply:
        lang === "ro"
          ? "Maaf kijiye, main sirf TableOS restaurant software aur aapke restaurant ke live data (tables, QR codes, orders, deliveries, staff, payments, customers, bookings, reviews) ke baray mein madad kar sakta hoon."
          : lang === "ur"
          ? "معذرت، میں صرف TableOS ریسٹورنٹ سافٹ ویئر اور آپ کے ریسٹورنٹ کے ڈیٹا (میزیں، آرڈرز، ڈلیوری، اسٹاف، ادائیگیاں، کسٹمرز، بکنگ، ریویوز) کے بارے میں مدد کر سکتا ہوں۔"
          : "I'm sorry, I cannot assist with that request. I can only help with TableOS restaurant operations — including tables & QR codes, orders, deliveries, menu stock, staff, payments, customers, bookings, and reviews.",
      metrics: [],
      details: [],
    });
  } catch (error) {
    return handleApiError(error);
  }
}
