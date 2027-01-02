import "server-only";
import { z } from "zod";
import { billTotals } from "@/lib/bill-totals";
import { AppError, NotFoundError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { menuUpToDate } from "@/services/organization/menu.service";
import { assertOpenForGuests } from "@/services/organization/guests";
import { prisma } from "@/lib/prisma";
import { benefitChoiceSchema, guestOrderItemSchema } from "@/lib/validations/guest";
import { readGuestIdentity } from "@/services/cx/identity.service";
import type { CookieReader } from "@/services/guest.service";
import { priceBenefits, priceCart } from "@/services/loyalty/checkout.service";
import { readRules } from "./config.service";
import { placeAt, searchPlaces } from "./maps.service";
import { assertPayment, placeInput, planDelivery, pointInput } from "./order.service";
import { openSlots } from "./quote.service";
import { requireDelivery } from "./ready";

async function venue(slug: string) {
  await requireDelivery();
  const restaurant = await prisma.restaurant.findFirst({ where: { slug, isActive: true }, select: { id: true, timezone: true, currency: true, taxRate: true } });
  if (!restaurant) throw new NotFoundError("Restaurant not found.");
  return restaurant;
}

export const cartQuoteInput = benefitChoiceSchema.extend(placeInput.shape).extend({ payment: z.enum(["CASH", "CARD"]).default("CASH"), items: z.array(guestOrderItemSchema).min(1).max(100) });

/** The whole bill for this address right now, worked out like the order itself will be. */
export async function quoteCart(slug: string, input: z.infer<typeof cartQuoteInput>, readCookie: CookieReader) {
  const restaurant = await venue(slug);
  await Promise.all([assertOpenForGuests(restaurant.id, input.scheduledFor ? new Date(input.scheduledFor) : new Date()), menuUpToDate()]);
  const customerId = (await readGuestIdentity(restaurant.id, readCookie))?.customerId ?? null;
  const choice = customerId ? input : { couponCode: input.couponCode };
  const { lines } = await priceCart(prisma, restaurant.id, customerId, customerId ? input.voucherIds : [], input.items);
  const total = (list: typeof lines) => sumMoney(list.map((l) => lineTotal(l.unitPrice, l.quantity)));
  const chosen = total(lines.slice(0, input.items.length));
  let plan = null;
  let slotProblem: string | null = null;
  try {
    plan = (await planDelivery(restaurant.id, { place: input, subtotal: chosen, payment: input.payment }, { check: false }))!;
  } catch (error) {
    // A time that is gone must not hide the price.
    if (!(error instanceof AppError) || error.code !== "SLOT_UNAVAILABLE") throw error;
    slotProblem = error.message;
    plan = (await planDelivery(restaurant.id, { place: { ...input, scheduledFor: null }, subtotal: chosen, payment: input.payment }, { check: false }))!;
  }
  const { quote, rules } = plan;
  const result = await priceBenefits(prisma, { restaurantId: restaurant.id, timezone: restaurant.timezone, channel: "DELIVERY", customerId, lines, deliveryFee: plan.fee, choice });
  const subtotal = total(lines);
  const bill = billTotals(subtotal, result.discount, Number(restaurant.taxRate ?? 0), 0);
  const totalAmount = sumMoney([bill.totalAmount, result.deliveryFee]);
  const problems = quote.problems.map((p) => p.message);
  if (slotProblem) problems.unshift(slotProblem);
  if (!problems.length) {
    try { assertPayment(plan, input.payment, chosen, totalAmount); } catch (error) { if (error instanceof AppError) problems.push(error.message); else throw error; }
  }
  return {
    ok: !problems.length, problems, codes: quote.problems.map((p) => p.code), subtotal, benefits: result.benefits, discount: result.discount, pointsUsed: result.pointsUsed, benefitProblems: result.problems,
    freeDishes: lines.slice(input.items.length).map((l) => ({ name: l.nameSnapshot, quantity: l.quantity })), taxAmount: bill.taxAmount,
    originalFee: quote.originalFee, deliveryFee: result.deliveryFee, freeReason: quote.freeReason, totalAmount, minOrder: quote.minOrder, methods: quote.methods, zone: quote.zone?.name ?? null,
    distanceKm: quote.distanceKm, distanceEstimated: quote.distanceSource === "ESTIMATED", minutes: quote.minutes ?? (plan.trip ? { min: plan.minutes, max: plan.minutes + 10 } : { min: rules.fallbackMinutes, max: rules.fallbackMinutes + 10 }),
  };
}
export type CartQuote = Awaited<ReturnType<typeof quoteCart>>;

export async function slotsFor(slug: string) {
  const restaurant = await venue(slug);
  return { days: await openSlots(restaurant.id, await readRules(restaurant.id)), timezone: restaurant.timezone };
}

export async function findAddress(slug: string, input: { q?: string; lat?: number; lng?: number }) {
  const restaurant = await venue(slug);
  if (!(await readRules(restaurant.id)).settings.addressSearch) throw new AppError("Address search is switched off. Move the pin on the map instead.", 404, "SEARCH_OFF");
  if (input.q) return { places: await searchPlaces(input.q) };
  const place = await placeAt({ lat: input.lat!, lng: input.lng! });
  return { places: place ? [place] : [] };
}

export const addressInput = z.object({
  label: z.string().trim().min(1).max(40).default("Home"), houseNumber: z.string().trim().min(1, "House number is required.").max(60), street: z.string().trim().min(1, "Street is required.").max(100),
  area: z.string().trim().min(2, "Area is required.").max(100), city: z.string().trim().min(2, "City is required.").max(80), landmark: z.string().trim().max(160).default(""), instructions: z.string().trim().max(300).default(""),
  point: pointInput.nullable().default(null), isDefault: z.boolean().default(false),
});
const MOST = 10;

/** Saved addresses belong to a customer who proved who they are. Without that there is nothing to show. */
async function customerOf(slug: string, readCookie: CookieReader) {
  const restaurant = await venue(slug);
  const customerId = (await readGuestIdentity(restaurant.id, readCookie))?.customerId;
  if (!customerId) throw new AppError("Confirm who you are to use saved addresses.", 403, "EMAIL_NOT_VERIFIED");
  return { restaurantId: restaurant.id, customerId };
}

export async function listAddresses(slug: string, readCookie: CookieReader) {
  const own = await customerOf(slug, readCookie);
  const rows = await prisma.customerAddress.findMany({ where: own, orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }] });
  return { addresses: rows.map((a) => ({ id: a.id, label: a.label, houseNumber: a.houseNumber, street: a.street, area: a.area, city: a.city, landmark: a.landmark ?? "", instructions: a.instructions ?? "", point: a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : null, isDefault: a.isDefault })) };
}
export type SavedAddress = Awaited<ReturnType<typeof listAddresses>>["addresses"][number];

export async function saveAddress(slug: string, input: z.infer<typeof addressInput>, readCookie: CookieReader) {
  const own = await customerOf(slug, readCookie);
  const { point, ...rest } = input;
  await prisma.$transaction(async (tx) => {
    const known = await tx.customerAddress.findFirst({ where: { ...own, label: { equals: input.label, mode: "insensitive" } }, select: { id: true } });
    if (!known && (await tx.customerAddress.count({ where: own })) >= MOST) throw new AppError(`You can keep up to ${MOST} addresses.`, 400, "ADDRESS_LIMIT");
    if (input.isDefault) await tx.customerAddress.updateMany({ where: own, data: { isDefault: false } });
    const data = { ...rest, landmark: rest.landmark || null, instructions: rest.instructions || null, lat: point?.lat ?? null, lng: point?.lng ?? null };
    if (known) await tx.customerAddress.update({ where: { id: known.id }, data });
    else await tx.customerAddress.create({ data: { ...own, ...data } });
  });
  return listAddresses(slug, readCookie);
}

export async function removeAddress(slug: string, id: string, readCookie: CookieReader) {
  const own = await customerOf(slug, readCookie);
  await prisma.customerAddress.deleteMany({ where: { id, ...own } });
  return listAddresses(slug, readCookie);
}
