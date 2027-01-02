import "server-only";
import { inBackground } from "@/lib/background";
import { partiesFit } from "@/lib/table-capacity";
import { provenIdentity, readGuestIdentity } from "@/services/cx/identity.service";
import type { CookieReader } from "@/services/guest.service";
import { recognize } from "@/services/cx/recognition.service";
import { ensureSession, setVisitDetails } from "@/services/dining-session.service";
import { parseZonedDateTime } from "@/lib/timezone";
import { BookingStatus, BookingType, Prisma } from "@prisma/client";
import { isValidPhoneNumber, parsePhoneNumber } from "libphonenumber-js";
import { z } from "zod";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { createToken, readToken } from "@/lib/signed-token";
import { assertOpenForGuests } from "@/services/organization/guests";
import { prisma } from "@/lib/prisma";
import { sendReservationConfirmationEmail } from "@/lib/email";
import { sendWhatsAppAlert } from "@/lib/whatsapp";

export const BOOKING_COOKIE = "booking-pass";
const BOOKING_PASS_MS = 60 * 86_400_000;

const RESERVATION_SLOT_MINUTES = 90;
const BLOCKING_BOOKING_STATUSES: BookingStatus[] = [
  "WAITING",
  "CONFIRMED",
  "READY",
  "SEATED",
];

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

export async function getPublicBookingInfo(
  slug: string,
  phone?: string,
  options?: { partySize?: number; reservedFor?: string },
  readCookie: CookieReader = () => undefined
) {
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
      reservationSlotMinutes: true,
      onlineBookingEnabled: true,
      waitlistEnabled: true,
      maxBookingPartySize: true,
      publicReviewsEnabled: true,
      timezone: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const parsedPartySize =
    options?.partySize && Number.isFinite(options.partySize) && options.partySize >= 1
      ? Math.floor(options.partySize)
      : undefined;

  const requestedDate =
    options?.reservedFor && options.reservedFor.trim()
      ? parseZonedDateTime(options.reservedFor, restaurant.timezone)
      : null;
  const hasValidDate =
    requestedDate !== null && !Number.isNaN(requestedDate.getTime());

  const slotMs = (restaurant.reservationSlotMinutes || RESERVATION_SLOT_MINUTES) * 60 * 1000;

  const [activeWaitlist, allActiveTables, overlappingBookings] = await Promise.all([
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
      where: {
        restaurantId: restaurant.id,
        isActive: true,
        ...(parsedPartySize ? { capacity: { gte: parsedPartySize } } : {}),
      },
      orderBy: { number: "asc" },
      select: {
        number: true,
        zone: true,
        capacity: true,
        status: true,
      },
    }),
    hasValidDate
      ? prisma.tableBooking.findMany({
          where: {
            restaurantId: restaurant.id,
            type: "RESERVATION",
            status: { in: BLOCKING_BOOKING_STATUSES },
            tableNumber: { not: null },
            reservedFor: {
              gte: new Date(requestedDate.getTime() - slotMs),
              lte: new Date(requestedDate.getTime() + slotMs),
            },
          },
          select: { tableNumber: true },
        })
      : Promise.resolve([]),
  ]);

  const bookedSet = new Set(
    overlappingBookings
      .map((b) => b.tableNumber)
      .filter((n): n is string => Boolean(n))
  );
  const isNearNow =
    hasValidDate && Math.abs(requestedDate.getTime() - Date.now()) < slotMs;

  const tables = allActiveTables.filter((t) => {
    if (bookedSet.has(t.number)) return false;
    if (isNearNow && (t.status === "OCCUPIED" || t.status === "NEEDS_CLEANING")) {
      return false;
    }
    return true;
  });

  let myBooking: {
    id: string;
    type: BookingType;
    status: BookingStatus;
    guestName: string;
    partySize: number;
    tableNumber: string | null;
    tableQrToken: string | null;
    tableMenuUrl: string | null;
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
      // A phone number alone does not prove who is asking: only the browser that booked sees the table and its link.
      const pass = readToken(readCookie(BOOKING_COOKIE) ?? "");
      const own = pass?.subject === latest.id && pass.matches(latest.guestPhone);
      const idx = activeWaitlist.findIndex((w) => w.id === latest.id);
      // The link is only given once staff say the table is ready: it allows ordering.
      let tableQrToken: string | null = null;
      if (own && latest.status === "READY" && latest.tableNumber) {
        const assignedTable = await prisma.table.findFirst({
          where: {
            restaurantId: restaurant.id,
            number: latest.tableNumber,
            isActive: true,
          },
          select: { qrCodeToken: true },
        });
        tableQrToken = assignedTable?.qrCodeToken ?? null;
      }
      myBooking = {
        id: latest.id,
        type: latest.type,
        status: latest.status,
        guestName: own ? latest.guestName.split(" ")[0] : "Your booking",
        partySize: latest.partySize,
        tableNumber: own ? latest.tableNumber : null,
        tableQrToken,
        tableMenuUrl: tableQrToken
          ? `/r/${restaurant.slug}/t/${tableQrToken}`
          : null,
        queuePosition: idx >= 0 ? idx + 1 : null,
        reservedFor: latest.reservedFor ? latest.reservedFor.toISOString() : null,
        createdAt: latest.createdAt.toISOString(),
      };
    }
  }

  return {
    restaurant,
    tables,
    rules: {
      reservationSlotMinutes: restaurant.reservationSlotMinutes,
      onlineBookingEnabled: restaurant.onlineBookingEnabled,
      waitlistEnabled: restaurant.waitlistEnabled,
      maxBookingPartySize: restaurant.maxBookingPartySize,
    },
    waitlistCount: activeWaitlist.length,
    estimatedWaitMinutes: activeWaitlist.length * 10,
    myBooking,
  };
}

/** Bookings of one restaurant are decided one at a time, so two guests cannot get the same last table. */
const lockBookings = (tx: Prisma.TransactionClient, restaurantId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bookings:${restaurantId}`}))`;

/** Reservations whose time overlaps the given one. */
const reservedAround = (restaurantId: string, at: Date, slotMs: number) =>
  ({
    restaurantId,
    type: "RESERVATION",
    status: { in: BLOCKING_BOOKING_STATUSES },
    reservedFor: { gte: new Date(at.getTime() - slotMs), lte: new Date(at.getTime() + slotMs) },
  }) satisfies Prisma.TableBookingWhereInput;

export async function createPublicBooking(
  slug: string,
  input: z.infer<typeof createPublicBookingSchema>,
  readCookie: CookieReader
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      reservationSlotMinutes: true,
      onlineBookingEnabled: true,
      waitlistEnabled: true,
      maxBookingPartySize: true,
      whatsappAlertPhone: true,
      alertNewBooking: true,
      timezone: true,
    },
  });
  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  await assertOpenForGuests(restaurant.id);

  const verified = await readGuestIdentity(restaurant.id, readCookie);

  if (input.type === "RESERVATION" && !restaurant.onlineBookingEnabled) {
    throw new AppError(
      "Online table reservations are currently paused by the restaurant.",
      400,
      "BOOKING_DISABLED"
    );
  }
  if (input.type === "WAITLIST" && !restaurant.waitlistEnabled) {
    throw new AppError(
      "The live waitlist is currently paused by the restaurant.",
      400,
      "WAITLIST_DISABLED"
    );
  }
  if (input.partySize > (restaurant.maxBookingPartySize || 12)) {
    throw new AppError(
      `Maximum ${restaurant.maxBookingPartySize || 12} guests allowed per online booking.`,
      400,
      "MAX_PARTY_SIZE_EXCEEDED"
    );
  }

  const reservedForDate =
    input.type === "RESERVATION" && input.reservedFor
      ? parseZonedDateTime(input.reservedFor, restaurant.timezone)
      : null;

  if (input.type === "RESERVATION") {
    if (!reservedForDate || Number.isNaN(reservedForDate.getTime())) {
      throw new AppError(
        "Please select a valid reservation date and time.",
        400,
        "INVALID_RESERVATION_TIME"
      );
    }
    await assertOpenForGuests(restaurant.id, reservedForDate);
  }

  const requestedTable = input.tableNumber?.trim() || null;
  const slotMs = (restaurant.reservationSlotMinutes || RESERVATION_SLOT_MINUTES) * 60 * 1000;

  const booking = await prisma.$transaction(async (tx) => {
    await lockBookings(tx, restaurant.id);
    if (requestedTable) {
      // Lock the target table row inside the transaction to prevent concurrent double-bookings.
      const lockedTables = await tx.$queryRaw<
        Array<{ id: string; number: string; capacity: number; status: string }>
      >(
        Prisma.sql`SELECT id, number, capacity, status FROM "Table" WHERE "restaurantId" = ${restaurant.id} AND "number" = ${requestedTable} AND "isActive" = true FOR UPDATE`
      );

      const targetTable = lockedTables[0];
      if (!targetTable) {
        throw new NotFoundError(
          `Selected table "${requestedTable}" does not exist or is inactive.`
        );
      }

      if (input.partySize > targetTable.capacity) {
        throw new AppError(
          `Table ${targetTable.number} has only ${targetTable.capacity} seats. Please select a table with at least ${input.partySize} seats.`,
          400,
          "CAPACITY_EXCEEDED"
        );
      }

      if (input.type === "RESERVATION" && reservedForDate) {
        const isNearNow =
          Math.abs(reservedForDate.getTime() - Date.now()) < slotMs;
        if (
          isNearNow &&
          (targetTable.status === "OCCUPIED" ||
            targetTable.status === "NEEDS_CLEANING")
        ) {
          throw new ConflictError(
            `Table ${targetTable.number} is currently occupied or being cleaned and unavailable for this time.`
          );
        }

        const conflicting = await tx.tableBooking.findFirst({
          where: { ...reservedAround(restaurant.id, reservedForDate, slotMs), tableNumber: targetTable.number },
          select: { id: true },
        });

        if (conflicting) {
          throw new ConflictError(
            `Table ${targetTable.number} is already reserved for that date and time. Please choose another table or time.`
          );
        }
      }
    } else if (input.type === "RESERVATION" && reservedForDate) {
      // Even if no specific table was passed via direct API call, ensure at least one eligible table is free.
      const tables = await tx.table.findMany({
        where: { restaurantId: restaurant.id, isActive: true },
        select: { number: true, status: true, capacity: true },
      });

      const sameTime = await tx.tableBooking.findMany({
        where: reservedAround(restaurant.id, reservedForDate, slotMs),
        select: { tableNumber: true, partySize: true },
      });
      const taken = new Set(sameTime.map((b) => b.tableNumber).filter(Boolean));
      const isNearNow =
        Math.abs(reservedForDate.getTime() - Date.now()) < slotMs;
      const free = tables.filter(
        (t) => !taken.has(t.number) && !(isNearNow && (t.status === "OCCUPIED" || t.status === "NEEDS_CLEANING"))
      );
      // Bookings that wait for a table to be chosen need one of the free tables too.
      const waiting = sameTime.filter((b) => !b.tableNumber).map((b) => b.partySize);
      const largest = Math.max(0, ...free.map((t) => t.capacity));

      if (input.partySize > largest || !partiesFit([...waiting, input.partySize], free.map((t) => t.capacity))) {
        throw new ConflictError(
          `No available tables can accommodate ${input.partySize} guests for the selected date and time.`
        );
      }
    }

    return tx.tableBooking.create({
      data: {
        restaurantId: restaurant.id,
        type: input.type,
        status: "WAITING",
        guestName: input.guestName,
        guestPhone: input.guestPhone,
        guestEmail: input.guestEmail || null,
        partySize: input.partySize,
        tableNumber: requestedTable,
        reservedFor:
          reservedForDate && !Number.isNaN(reservedForDate.getTime())
            ? reservedForDate
            : null,
        notes: input.notes || null,
      },
    });
  }, { timeout: 15_000, maxWait: 10_000 });

  await recognize(
    restaurant.id,
    { contextType: "BOOKING", contextId: booking.id, bookingId: booking.id, channel: input.type === "WAITLIST" ? "WAITLIST" : "BOOKING", label: input.guestName },
    verified ? provenIdentity(verified) : { phone: input.guestPhone, email: input.guestEmail }
  );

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

  if (restaurant.alertNewBooking) {
    inBackground("BOOKING_ALERT", () => sendWhatsAppAlert(
      restaurant.id,
      `📅 New ${input.type} at ${restaurant.name}\nGuest: ${input.guestName} (${input.partySize} ppl)${
        booking.tableNumber ? `\nPreferred Table: ${booking.tableNumber}` : ""
      }\nPhone: ${input.guestPhone}${
        queuePosition ? `\nQueue #${queuePosition}` : ""
      }`,
      restaurant.whatsappAlertPhone || undefined
    ));
  }

  const guestEmail = input.guestEmail;
  if (guestEmail) {
    inBackground("BOOKING_EMAIL", () => sendReservationConfirmationEmail({
      restaurantId: restaurant.id,
      to: guestEmail,
      restaurantName: restaurant.name,
      bookingId: booking.id,
      type: input.type,
      guestName: input.guestName,
      partySize: input.partySize,
      reservedFor: booking.reservedFor ? booking.reservedFor.toISOString() : null,
      timeZone: restaurant.timezone,
      tableNumber: booking.tableNumber,
      queuePosition,
      notes: input.notes || null,
    }));
  }

  return {
    /** Kept in a cookie, never shown. */
    pass: createToken(booking.id, Date.now() + BOOKING_PASS_MS, booking.guestPhone),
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
  const [latest, upcoming] = await Promise.all([
    prisma.tableBooking.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 60 }),
    // A table reserved weeks ago for tonight must not be pushed out by newer bookings.
    prisma.tableBooking.findMany({
      where: { restaurantId, status: { in: ["WAITING", "CONFIRMED", "READY"] }, reservedFor: { gte: new Date(Date.now() - 86_400_000) } },
      orderBy: { reservedFor: "asc" },
      take: 300,
    }),
  ]);
  const rows = [...new Map([...latest, ...upcoming].map((r) => [r.id, r])).values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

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

/** Checking a reservation in starts the table's visit, so it cannot be given away twice. */
async function seatBooking(
  tx: Prisma.TransactionClient,
  booking: { restaurantId: string; tableNumber: string | null; partySize: number }
) {
  await tx.$queryRaw`
    SELECT "id" FROM "Table" WHERE "restaurantId" = ${booking.restaurantId} AND "number" = ${booking.tableNumber} FOR UPDATE`;
  const table = await tx.table.findFirst({
    where: { restaurantId: booking.restaurantId, number: booking.tableNumber!, isActive: true },
    select: { id: true, number: true, status: true, capacity: true, activeSessionId: true },
  });
  if (!table) throw new NotFoundError("That table no longer exists.");
  if (table.activeSessionId || table.status === "NEEDS_CLEANING") {
    throw new ConflictError(`Table ${table.number} is not free yet.`);
  }
  const { tableAccessMode } = await tx.restaurant.findUniqueOrThrow({
    where: { id: booking.restaurantId },
    select: { tableAccessMode: true },
  });
  const visit = await ensureSession(tx, { restaurantId: booking.restaurantId, tableId: table.id, mode: tableAccessMode });
  if (booking.partySize <= table.capacity) {
    await setVisitDetails(tx, booking.restaurantId, table.id, { guestCount: booking.partySize });
  }
  return visit.id;
}

export async function updateRestaurantBooking(
  restaurantId: string,
  bookingId: string,
  input: z.infer<typeof updateBookingSchema>
) {
  const existing = await prisma.tableBooking.findFirst({
    where: { id: bookingId, restaurantId },
    include: { restaurant: { select: { name: true, slug: true, reservationSlotMinutes: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Booking not found.");
  }
  const slotMs = (existing.restaurant.reservationSlotMinutes || RESERVATION_SLOT_MINUTES) * 60_000;

  const { booking: updated, sessionId } = await prisma.$transaction(async (tx) => {
    await lockBookings(tx, restaurantId);
    const before = await tx.tableBooking.findUniqueOrThrow({ where: { id: bookingId } });
    const table = input.tableNumber === undefined ? before.tableNumber : input.tableNumber || null;
    const holdsTable = BLOCKING_BOOKING_STATUSES.includes(input.status) && (table !== before.tableNumber || !BLOCKING_BOOKING_STATUSES.includes(before.status));
    if (table && holdsTable && before.type === "RESERVATION" && before.reservedFor) {
      const other = await tx.tableBooking.findFirst({
        where: { ...reservedAround(restaurantId, before.reservedFor, slotMs), tableNumber: table, id: { not: bookingId } },
        select: { guestName: true },
      });
      if (other) throw new ConflictError(`Table ${table} is already reserved for ${other.guestName} around that time. Choose another table.`);
    }
    const booking = await tx.tableBooking.update({
      where: { id: bookingId },
      data: {
        status: input.status,
        ...(input.tableNumber !== undefined
          ? { tableNumber: input.tableNumber || null }
          : {}),
      },
    });
    if (input.status === "SEATED" && before.status !== "SEATED" && booking.tableNumber) {
      return { booking, sessionId: await seatBooking(tx, booking) };
    }
    return { booking, sessionId: null };
  }, { timeout: 15_000, maxWait: 10_000 });
  if (sessionId) {
    await recognize(
      restaurantId,
      { contextType: "BOOKING", contextId: updated.id, bookingId: updated.id, sessionId, channel: "CHECK_IN", label: updated.guestName },
      { phone: updated.guestPhone, email: updated.guestEmail }
    );
  }

  if (input.status === "CONFIRMED" && existing.guestPhone) {
    let preOrderUrl = "";
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ??
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");

    if (updated.tableNumber) {
      const assignedTable = await prisma.table.findFirst({
        where: {
          restaurantId,
          number: updated.tableNumber,
          isActive: true,
        },
        select: { qrCodeToken: true },
      });
      if (assignedTable?.qrCodeToken) {
        const relative = `/r/${existing.restaurant.slug}/t/${assignedTable.qrCodeToken}`;
        preOrderUrl = baseUrl ? `${baseUrl}${relative}` : relative;
      }
    }
    if (!preOrderUrl) {
      const relative = `/r/${existing.restaurant.slug}`;
      preOrderUrl = baseUrl ? `${baseUrl}${relative}` : relative;
    }

    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(
      preOrderUrl
    )}`;

    inBackground("BOOKING_ALERT", () => sendWhatsAppAlert(
      restaurantId,
      `✅ Booking CONFIRMED at ${existing.restaurant.name}!\n` +
        `Guest: ${existing.guestName} (${existing.partySize} guests)\n` +
        `${
          updated.tableNumber
            ? `Assigned Table: ${updated.tableNumber}\n`
            : ""
        }` +
        `Pre-order Menu & Table Link:\n${preOrderUrl}\n` +
        `Table QR Code:\n${qrImageUrl}`,
      existing.guestPhone
    ));
  }

  if (input.status === "READY" && existing.guestPhone) {
    inBackground("BOOKING_ALERT", () => sendWhatsAppAlert(
      restaurantId,
      `✅ Hi ${existing.guestName}, your table${
        updated.tableNumber ? ` (${updated.tableNumber})` : ""
      } is READY at ${existing.restaurant.name}! Please head to the host desk.`,
      existing.guestPhone
    ));
  }

  return {
    id: updated.id,
    status: updated.status,
    tableNumber: updated.tableNumber,
  };
}
