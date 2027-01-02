import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { logError } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { preferenceSchema, verifyContactSchema } from "@/lib/validations/guest";
import {
  confirmCode, forgetIdentity, identityCookieName, phoneCodesAvailable, readGuestIdentity, savePreference, sendCode, setIdentityCookie,
} from "./identity.service";
import { cxReady } from "./ready";

export async function publicRestaurant(slug: string) {
  const restaurant = await prisma.restaurant.findFirst({ where: { slug, isActive: true }, select: { id: true, name: true } });
  if (!restaurant) throw new NotFoundError("Restaurant not found.");
  return restaurant;
}

/** Only what the customer already knows about themselves. */
export async function currentIdentity(restaurantId: string, request: NextRequest) {
  const verified = await readGuestIdentity(restaurantId, requestCookies(request));
  return {
    available: await cxReady(),
    phoneCodes: phoneCodesAvailable(),
    identity: verified && { name: verified.name, channel: verified.channel, contact: verified.contact, remembered: verified.remembered },
  };
}

/** Sends a code, checks it, or signs out. `onVerified` lets each page link what the customer was doing there. */
export async function handleIdentity(request: NextRequest, restaurant: { id: string; name: string }, onVerified?: (customerId: string | null) => Promise<void>) {
  await assertSharedLimit(`identity:${clientIp(request.headers)}`, 15, 10 * 60_000);
  const input = verifyContactSchema.parse(await request.json());
  if (input.action === "send") {
    await sendCode(restaurant, input.channel, input.contact);
    return NextResponse.json({ sent: true });
  }
  const response = NextResponse.json({ ok: true });
  if (input.action === "forget") {
    await forgetIdentity(restaurant.id, requestCookies(request), input.everywhere);
    response.cookies.delete(identityCookieName(restaurant.id));
    return response;
  }
  const before = await readGuestIdentity(restaurant.id, requestCookies(request));
  const session = await confirmCode(restaurant.id, input, before?.customerId);
  setIdentityCookie(response, restaurant.id, session);
  // The code was right, so a problem with older orders must not turn the sign-in into an error.
  await onVerified?.(session.customerId).catch((error) => logError("IDENTITY_HISTORY", error));
  return response;
}

export async function updatePreference(request: NextRequest, restaurantId: string) {
  const verified = await readGuestIdentity(restaurantId, requestCookies(request));
  if (!verified?.customerId) throw new ForbiddenError("Confirm who you are to save preferences.");
  await savePreference(restaurantId, verified.customerId, preferenceSchema.parse(await request.json()));
}
