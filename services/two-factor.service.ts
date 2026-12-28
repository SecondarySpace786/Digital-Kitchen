import "server-only";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import { AppError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { open, seal } from "@/lib/secret-box";
import { createTotpSecret, totpUri, verifyTotp } from "@/lib/totp";

const hashRecovery = (code: string) => createHash("sha256").update(code.toUpperCase()).digest("hex");

async function findUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, passwordHash: true, totpSecret: true, totpEnabledAt: true },
  });
  if (!user) throw new NotFoundError("Sign in with your own account to manage two-factor sign-in.");
  return user;
}

export async function assertPassword(userId: string, password: string) {
  const user = await findUser(userId);
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError("Current password is incorrect.", 400, "INVALID_CURRENT_PASSWORD");
  }
  return user;
}

export async function twoFactorStatus(userId: string) {
  return { enabled: Boolean((await findUser(userId)).totpEnabledAt) };
}

/** Stores a new, not yet active, secret and returns what the authenticator app needs. */
export async function setUpTwoFactor(userId: string, password: string) {
  const user = await assertPassword(userId, password);
  if (user.totpEnabledAt) throw new AppError("Two-factor sign-in is already on.", 409);
  const secret = createTotpSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: seal(secret) } });
  return { secret, qr: await QRCode.toDataURL(totpUri(secret, user.email), { margin: 1, width: 220 }) };
}

/** Turns it on once the app proves it has the secret. Recovery codes are shown only now. */
export async function enableTwoFactor(userId: string, code: string) {
  const user = await findUser(userId);
  if (!user.totpSecret || !verifyTotp(open(user.totpSecret), code)) {
    throw new AppError("That code is not correct.", 400, "INVALID_CODE");
  }
  const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(5).toString("hex").toUpperCase());
  await prisma.user.update({
    where: { id: userId },
    data: { totpEnabledAt: new Date(), recoveryCodeHashes: recoveryCodes.map(hashRecovery) },
  });
  return { recoveryCodes };
}

export async function disableTwoFactor(userId: string, password: string) {
  await assertPassword(userId, password);
  await prisma.user.update({
    where: { id: userId },
    data: { totpSecret: null, totpEnabledAt: null, recoveryCodeHashes: [] },
  });
}

/** Accepts an authenticator code, or a recovery code that is then used up. */
export async function checkSecondFactor(
  user: { id: string; totpSecret: string | null; recoveryCodeHashes: string[] },
  code: string
) {
  if (user.totpSecret && verifyTotp(open(user.totpSecret), code)) return true;
  const hash = hashRecovery(code.trim());
  if (!user.recoveryCodeHashes.includes(hash)) return false;
  await prisma.user.update({
    where: { id: user.id },
    data: { recoveryCodeHashes: user.recoveryCodeHashes.filter((stored) => stored !== hash) },
  });
  return true;
}
