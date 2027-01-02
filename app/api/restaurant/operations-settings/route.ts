import { assertFreshLogin } from "@/lib/fresh-login";
import { isOwner } from "@/lib/access";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import { guardSharedSettings } from "@/services/organization/settings.service";

const operationsSettingsSchema = z.object({
  // 1. Receipt & 80mm Thermal Printer
  taxLabel: z.string().trim().max(40).optional().or(z.literal("")),
  taxRegistrationNumber: z.string().trim().max(60).optional().or(z.literal("")),
  receiptFooterNote: z.string().trim().max(240).optional().or(z.literal("")),
  showWifiOnBill: z.boolean().optional(),

  // 2. Booking & Waitlist Rules
  reservationSlotMinutes: z.coerce.number().int().min(30).max(240).optional(),
  onlineBookingEnabled: z.boolean().optional(),
  waitlistEnabled: z.boolean().optional(),
  maxBookingPartySize: z.coerce.number().int().min(1).max(50).optional(),

  // 3. WhatsApp & Sound Alert Preferences
  whatsappAlertPhone: z.string().trim().max(30).optional().or(z.literal("")),
  alertNewOrder: z.boolean().optional(),
  alertWaiterCall: z.boolean().optional(),
  alertNewBooking: z.boolean().optional(),
  soundAlertsEnabled: z.boolean().optional(),

  // 4. Payment Methods & Local Wallets
  acceptedPaymentMethods: z
    .array(
      z.enum([
        "CARD",
        "APPLE_PAY",
        "GOOGLE_PAY",
        "EASYPAISA",
        "JAZZCASH",
        "BANK_TRANSFER",
        "CASH",
      ])
    )
    .min(1, "Select at least one accepted payment method.")
    .optional(),
  bankAccountTitle: z.string().trim().max(80).optional().or(z.literal("")),
  bankIban: z.string().trim().max(60).optional().or(z.literal("")),
  easypaisaNumber: z.string().trim().max(30).optional().or(z.literal("")),
  jazzcashNumber: z.string().trim().max(30).optional().or(z.literal("")),

  // 5. Customer Reviews & Pagination
  publicReviewsEnabled: z.boolean().optional(),
  reviewsPerPage: z.coerce.number().int().min(2).max(50).optional(),
});

async function changesPaymentDestinations(restaurantId: string, input: Record<string, unknown>) {
  const current = await prisma.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { bankAccountTitle: true, bankIban: true, easypaisaNumber: true, jazzcashNumber: true },
  });
  const changed = Object.entries(current).some(
    ([field, value]) => input[field] !== undefined && (input[field] || null) !== (value || null)
  );
  return changed;
}

export async function GET() {
  try {
    const session = await requireApiPermission("settings.manage");
    if (!session.restaurantId) {
      return NextResponse.json({ settings: null });
    }
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: {
        taxLabel: true,
        taxRegistrationNumber: true,
        receiptFooterNote: true,
        showWifiOnBill: true,
        reservationSlotMinutes: true,
        onlineBookingEnabled: true,
        waitlistEnabled: true,
        maxBookingPartySize: true,
        whatsappAlertPhone: true,
        alertNewOrder: true,
        alertWaiterCall: true,
        alertNewBooking: true,
        soundAlertsEnabled: true,
        acceptedPaymentMethods: true,
        bankAccountTitle: true,
        bankIban: true,
        easypaisaNumber: true,
        jazzcashNumber: true,
        publicReviewsEnabled: true,
        reviewsPerPage: true,
      },
    });
    return NextResponse.json({ settings: restaurant });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = await request.json();
    const input = operationsSettingsSchema.parse(body);
    // Where guests send money is the owner's decision alone.
    if (await changesPaymentDestinations(session.restaurantId, input)) {
      if (!isOwner(session.role)) throw new ForbiddenError("Only the owner can change payment account details.");
      assertFreshLogin(session);
    }

    const updated = await prisma.$transaction(async (tx) => {
      await guardSharedSettings(tx, session.restaurantId, { ...input, ...(input.taxLabel === "" ? { taxLabel: "Tax" } : {}) });
      const restaurant = await tx.restaurant.update({
        where: { id: session.restaurantId },
        data: {
          ...(input.taxLabel !== undefined
            ? { taxLabel: input.taxLabel || "Tax" }
            : {}),
          ...(input.taxRegistrationNumber !== undefined
            ? { taxRegistrationNumber: input.taxRegistrationNumber || null }
            : {}),
          ...(input.receiptFooterNote !== undefined
            ? { receiptFooterNote: input.receiptFooterNote || null }
            : {}),
          ...(input.showWifiOnBill !== undefined
            ? { showWifiOnBill: input.showWifiOnBill }
            : {}),
          ...(input.reservationSlotMinutes !== undefined
            ? { reservationSlotMinutes: input.reservationSlotMinutes }
            : {}),
          ...(input.onlineBookingEnabled !== undefined
            ? { onlineBookingEnabled: input.onlineBookingEnabled }
            : {}),
          ...(input.waitlistEnabled !== undefined
            ? { waitlistEnabled: input.waitlistEnabled }
            : {}),
          ...(input.maxBookingPartySize !== undefined
            ? { maxBookingPartySize: input.maxBookingPartySize }
            : {}),
          ...(input.whatsappAlertPhone !== undefined
            ? { whatsappAlertPhone: input.whatsappAlertPhone || null }
            : {}),
          ...(input.alertNewOrder !== undefined
            ? { alertNewOrder: input.alertNewOrder }
            : {}),
          ...(input.alertWaiterCall !== undefined
            ? { alertWaiterCall: input.alertWaiterCall }
            : {}),
          ...(input.alertNewBooking !== undefined
            ? { alertNewBooking: input.alertNewBooking }
            : {}),
          ...(input.soundAlertsEnabled !== undefined
            ? { soundAlertsEnabled: input.soundAlertsEnabled }
            : {}),
          ...(input.acceptedPaymentMethods !== undefined
            ? { acceptedPaymentMethods: input.acceptedPaymentMethods }
            : {}),
          ...(input.bankAccountTitle !== undefined
            ? { bankAccountTitle: input.bankAccountTitle || null }
            : {}),
          ...(input.bankIban !== undefined
            ? { bankIban: input.bankIban || null }
            : {}),
          ...(input.easypaisaNumber !== undefined
            ? { easypaisaNumber: input.easypaisaNumber || null }
            : {}),
          ...(input.jazzcashNumber !== undefined
            ? { jazzcashNumber: input.jazzcashNumber || null }
            : {}),
          ...(input.publicReviewsEnabled !== undefined
            ? { publicReviewsEnabled: input.publicReviewsEnabled }
            : {}),
          ...(input.reviewsPerPage !== undefined
            ? { reviewsPerPage: input.reviewsPerPage }
            : {}),
        },
        select: {
          taxLabel: true,
          taxRegistrationNumber: true,
          receiptFooterNote: true,
          showWifiOnBill: true,
          reservationSlotMinutes: true,
          onlineBookingEnabled: true,
          waitlistEnabled: true,
          maxBookingPartySize: true,
          whatsappAlertPhone: true,
          alertNewOrder: true,
          alertWaiterCall: true,
          alertNewBooking: true,
          soundAlertsEnabled: true,
          acceptedPaymentMethods: true,
          bankAccountTitle: true,
          bankIban: true,
          easypaisaNumber: true,
          jazzcashNumber: true,
          publicReviewsEnabled: true,
          reviewsPerPage: true,
        },
      });

      await recordStaffActivitySafe(tx, {
        restaurantId: session.restaurantId,
        userId: session.userId,
        action: "Updated receipt, booking, alert, and payment settings",
        entityType: "Restaurant",
        entityId: session.restaurantId,
      });

      return restaurant;
    });

    return NextResponse.json({ settings: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
