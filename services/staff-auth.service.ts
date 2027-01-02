import "server-only";
import { reachableBranches } from "@/services/organization/access.service";
import bcrypt from "bcryptjs";
import { CredentialsSignin } from "next-auth";
import { recordStaffActivitySafe } from "@/lib/activity";
import { entryBinding } from "@/lib/demo/tokens";
import { readToken } from "@/lib/signed-token";
import { afterFailedAttempt, isLocked, MAX_ATTEMPTS } from "@/lib/login-guard";
import { prisma } from "@/lib/prisma";
import { currentSlug } from "@/services/seo/address.service";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { isTrustedDevice } from "@/lib/trusted-device";
import { recordFailedLogin, startLogin } from "@/services/login-session.service";
import { checkSecondFactor } from "@/services/two-factor.service";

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
  totpSecret: true,
  totpEnabledAt: true,
  recoveryCodeHashes: true,
  restaurant: {
    select: { id: true, slug: true, name: true, isActive: true, pinDevicesOnly: true, pinDeviceVersion: true },
  },
} as const;

/** Room for a whole team starting a shift on one Wi-Fi, but not for guessing PINs across accounts. */
export async function assertMayTry(headers: Headers) {
  try {
    await assertSharedLimit(`login:${clientIp(headers)}`, 60, 10 * 60_000);
  } catch {
    throw new TooManyAttemptsError();
  }
}

const findUser = (where: { email: string }) => prisma.user.findUnique({ where, select: userSelect });
type LoginUser = NonNullable<Awaited<ReturnType<typeof findUser>>>;

/** Surfaced to the sign-in form as `result.code`. */
export class SecondFactorError extends CredentialsSignin {
  constructor(public code: "otp_required" | "otp_invalid") {
    super();
  }
}

export class TooManyAttemptsError extends CredentialsSignin {
  code = "too_many";
}

/** What the person typed besides their password, and where they typed it. */
export interface LoginContext {
  headers: Headers;
  otp: string;
}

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
async function verify(
  user: LoginUser | null,
  check: (user: LoginUser) => Promise<boolean>,
  { headers, otp }: LoginContext
) {
  if (!user?.isActive || isLocked(user.lockedUntil)) return null;
  // Somebody whose own branch is suspended may still work in another one.
  if (user.role !== "SUPER_ADMIN" && !user.restaurant?.isActive && !(await reachableBranches(user.id, null)).length) return null;

  // The attempt is counted before the secret is compared, so parallel guesses cannot share a count.
  const { failedLoginCount } = await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: { increment: 1 } },
    select: { failedLoginCount: true },
  });
  if (failedLoginCount > MAX_ATTEMPTS) return null;

  const fail = async () => {
    await prisma.user.update({ where: { id: user.id }, data: afterFailedAttempt(failedLoginCount - 1) });
    await recordFailedLogin(user.id, headers);
  };

  if (!(await check(user))) {
    await fail();
    return null;
  }

  if (user.totpEnabledAt) {
    if (!otp) {
      // The password was right: asking for the code is not a failed attempt.
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: failedLoginCount - 1 } });
      throw new SecondFactorError("otp_required");
    }
    if (!(await checkSecondFactor(user, otp))) {
      await fail();
      throw new SecondFactorError("otp_invalid");
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
  });
  return { ...sessionUser(user), loginId: await startLogin(user, headers) };
}

/** Passwordless entry into a demo account, or back out of one, with a server-signed token. */
export async function verifyDemoEntry(token: string, { headers }: LoginContext) {
  const entry = readToken(token);
  if (!entry) return null;
  const user = await prisma.user.findUnique({ where: { id: entry.subject }, select: userSelect });
  if (!user?.isActive || !user.restaurant?.isActive || !entry.matches(entryBinding(user.passwordHash))) return null;
  return { ...sessionUser(user), loginId: await startLogin(user, headers) };
}

export async function verifyEmailLogin(email: string, password: string, context: LoginContext) {
  return verify(await findUser({ email }), (user) => bcrypt.compare(password, user.passwordHash), context);
}

export async function verifyStaffLogin(
  input: { restaurantCode: string; identifier: string; secret: string },
  context: LoginContext
) {
  const cookieHeader = context.headers.get("cookie") ?? "";
  const code = input.restaurantCode.trim().toLowerCase();
  const identifier = input.identifier.trim();
  if (!code || !identifier || !input.secret) return null;
  const slug = await currentSlug(code);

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
  }, context);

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
