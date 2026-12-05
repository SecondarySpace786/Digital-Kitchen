import { BookingStatus, BookingType } from "@prisma/client";
import { isValidPhoneNumber, parsePhoneNumber } from "libphonenumber-js";
import { z } from "zod";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";

function normalizeServerPhoneToE164(raw: string): string | null {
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

export const createPublicBookingSchema = z.object({
  type: z.enum(["RESERVATION", "WAITLIST"]).default("RESERVATION"),
  guestName: z.string().trim().min(2).max(80),
  guestPhone: z
    .string()
    .trim()
    .transform((val, ctx) => {
      const normalized = normalizeServerPhoneToE164(val);
      if (!normalized) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Please enter a valid phone number (e.g. 0340 1234567 for PK or +447123456789).",
        });
        return z.NEVER;
      }
      return normalized;
    }),
  guestEmail: z.string().trim().email().optional().or(z.literal("")),
  partySize: z.coerce.number().int().min(1).max(30).default(2),
  tableNumber: z.string().trim().max(20).optional().or(z.literal("")),
  reservedFor: z.string().optional().or(z.literal("")),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
});

export const updateBookingSchema = z.object({
  status: z.enum(["WAITING", "CONFIRMED", "READY", "SEATED", "CANCELLED"]),
  tableNumber: z.string().trim().max(20).optional().or(z.literal("")),
});

export async function getPublicBookingInfo(slug: string, phone?: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      address: true,
      phone: true,
      openingTime: true,
      closingTime: true,
      openingDays: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const [activeWaitlist, tables] = await Promise.all([
    prisma.tableBooking.findMany({
      where: {
        restaurantId: restaurant.id,
        type: "WAITLIST",
        status: { in: ["WAITING", "READY"] },
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        guestName: true,
        guestPhone: true,
        partySize: true,
        status: true,
        tableNumber: true,
        createdAt: true,
      },
    }),
    prisma.table.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: { number: "asc" },
      select: {
        number: true,
        zone: true,
        capacity: true,
        status: true,
      },
    }),
  ]);

  let myBooking: {
    id: string;
    type: BookingType;
    status: BookingStatus;
    guestName: string;
    partySize: number;
    tableNumber: string | null;
    queuePosition: number | null;
    reservedFor: string | null;
    createdAt: string;
  } | null = null;

  if (phone?.trim()) {
    const cleanPhone =
      normalizeServerPhoneToE164(phone) ?? phone.trim().replace(/[\s()-]/g, "");
    const latest = await prisma.tableBooking.findFirst({
      where: {
        restaurantId: restaurant.id,
        guestPhone: cleanPhone,
        status: { in: ["WAITING", "CONFIRMED", "READY"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (latest) {
      const idx = activeWaitlist.findIndex((w) => w.id === latest.id);
      myBooking = {
        id: latest.id,
        type: latest.type,
        status: latest.status,
        guestName: latest.guestName,
        partySize: latest.partySize,
        tableNumber: latest.tableNumber,
        queuePosition: idx >= 0 ? idx + 1 : null,
        reservedFor: latest.reservedFor ? latest.reservedFor.toISOString() : null,
        createdAt: latest.createdAt.toISOString(),
      };
    }
  }

  return {
    restaurant,
    tables,
    waitlistCount: activeWaitlist.length,
    estimatedWaitMinutes: activeWaitlist.length * 10,
    myBooking,
  };
}

export async function createPublicBooking(
  slug: string,
  input: z.infer<typeof createPublicBookingSchema>
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: { id: true, name: true },
  });
  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const reservedForDate =
    input.type === "RESERVATION" && input.reservedFor
      ? new Date(input.reservedFor)
      : null;

  const booking = await prisma.tableBooking.create({
    data: {
      restaurantId: restaurant.id,
      type: input.type,
      status: "WAITING",
      guestName: input.guestName,
      guestPhone: input.guestPhone,
      guestEmail: input.guestEmail || null,
      partySize: input.partySize,
      tableNumber: input.tableNumber || null,
      reservedFor:
        reservedForDate && !Number.isNaN(reservedForDate.getTime())
          ? reservedForDate
          : null,
      notes: input.notes || null,
    },
  });

  let queuePosition: number | null = null;
  if (input.type === "WAITLIST") {
    queuePosition = await prisma.tableBooking.count({
      where: {
        restaurantId: restaurant.id,
        type: "WAITLIST",
        status: { in: ["WAITING", "READY"] },
        createdAt: { lte: booking.createdAt },
      },
    });
  }

  void sendWhatsAppAlert(
    `📅 New ${input.type} at ${restaurant.name}\nGuest: ${input.guestName} (${input.partySize} ppl)${
      booking.tableNumber ? `\nPreferred Table: ${booking.tableNumber}` : ""
    }\nPhone: ${input.guestPhone}${
      queuePosition ? `\nQueue #${queuePosition}` : ""
    }`
  );

  return {
    booking: {
      id: booking.id,
      type: booking.type,
      status: booking.status,
      guestName: booking.guestName,
      partySize: booking.partySize,
      tableNumber: booking.tableNumber,
      reservedFor: booking.reservedFor ? booking.reservedFor.toISOString() : null,
      createdAt: booking.createdAt.toISOString(),
    },
    queuePosition,
  };
}

export async function listRestaurantBookings(restaurantId: string) {
  const rows = await prisma.tableBooking.findMany({
    where: { restaurantId },
    orderBy: [{ createdAt: "desc" }],
    take: 60,
  });

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    guestName: r.guestName,
    guestPhone: r.guestPhone,
    guestEmail: r.guestEmail,
    partySize: r.partySize,
    reservedFor: r.reservedFor ? r.reservedFor.toISOString() : null,
    notes: r.notes,
    tableNumber: r.tableNumber,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function updateRestaurantBooking(
  restaurantId: string,
  bookingId: string,
  input: z.infer<typeof updateBookingSchema>
) {
  const existing = await prisma.tableBooking.findFirst({
    where: { id: bookingId, restaurantId },
    include: { restaurant: { select: { name: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Booking not found.");
  }

  const updated = await prisma.tableBooking.update({
    where: { id: bookingId },
    data: {
      status: input.status,
      ...(input.tableNumber !== undefined
        ? { tableNumber: input.tableNumber || null }
        : {}),
    },
  });

  if (input.status === "READY" && existing.guestPhone) {
    void sendWhatsAppAlert(
      `✅ Hi ${existing.guestName}, your table${
        updated.tableNumber ? ` (${updated.tableNumber})` : ""
      } is READY at ${existing.restaurant.name}! Please head to the host desk.`,
      existing.guestPhone
    );
  }

  return {
    id: updated.id,
    status: updated.status,
    tableNumber: updated.tableNumber,
  };
}
