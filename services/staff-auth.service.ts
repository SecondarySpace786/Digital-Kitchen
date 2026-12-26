import bcrypt from "bcryptjs";
import { recordStaffActivitySafe } from "@/lib/activity";
import { afterFailedAttempt, isLocked } from "@/lib/login-guard";
import { prisma } from "@/lib/prisma";
import { isTrustedDevice } from "@/lib/trusted-device";

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  passwordHash: true,
  pinHash: true,
  failedLoginCount: true,
  lockedUntil: true,
  restaurant: {
    select: { id: true, slug: true, name: true, isActive: true, pinDevicesOnly: true, pinDeviceVersion: true },
  },
} as const;

const findUser = (where: { email: string }) => prisma.user.findUnique({ where, select: userSelect });
type LoginUser = NonNullable<Awaited<ReturnType<typeof findUser>>>;

const sessionUser = (user: LoginUser) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  authMode: "traditional" as const,
  restaurantId: user.restaurant?.id ?? null,
  restaurantSlug: user.restaurant?.slug ?? null,
  restaurantName: user.restaurant?.name ?? null,
});

/** Checks a secret, counting failures so it cannot be guessed. */
async function verify(user: LoginUser | null, check: (user: LoginUser) => Promise<boolean>) {
  if (!user?.isActive || isLocked(user.lockedUntil)) return null;
  if (user.role !== "SUPER_ADMIN" && !user.restaurant?.isActive) return null;

  if (!(await check(user))) {
    await prisma.user.update({
      where: { id: user.id },
      data: afterFailedAttempt(user.failedLoginCount),
    });
    return null;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
  });
  return sessionUser(user);
}

export async function verifyEmailLogin(email: string, password: string) {
  return verify(await findUser({ email }), (user) => bcrypt.compare(password, user.passwordHash));
}

export async function verifyStaffLogin(
  input: { restaurantCode: string; identifier: string; secret: string },
  cookieHeader: string
) {
  const slug = input.restaurantCode.trim().toLowerCase();
  const identifier = input.identifier.trim();
  if (!slug || !identifier || !input.secret) return null;

  const user = await prisma.user.findFirst({
    where: {
      restaurant: { slug },
      OR: [
        { employeeCode: { equals: identifier, mode: "insensitive" } },
        { email: { equals: identifier, mode: "insensitive" } },
      ],
    },
    select: userSelect,
  });

  const signedIn = await verify(user, async ({ pinHash, passwordHash, restaurant }) => {
    const mayUsePin =
      !restaurant?.pinDevicesOnly ||
      isTrustedDevice(cookieHeader, restaurant.id, restaurant.pinDeviceVersion);
    if (pinHash && /^\d+$/.test(input.secret) && mayUsePin) {
      if (await bcrypt.compare(input.secret, pinHash)) return true;
    }
    return bcrypt.compare(input.secret, passwordHash);
  });

  if (signedIn?.restaurantId) {
    await recordStaffActivitySafe(prisma, {
      restaurantId: signedIn.restaurantId,
      userId: signedIn.id,
      action: "Staff signed in",
      entityType: "Auth",
      entityId: signedIn.id,
    });
  }
  return signedIn;
}
