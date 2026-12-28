import "server-only";
import bcrypt from "bcryptjs";
import { recordStaffActivitySafe } from "@/lib/activity";
import { sendEmail } from "@/lib/email";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { createResetToken, readResetToken, RESET_LINK_MINUTES } from "@/lib/reset-token";

/** From configuration only: a request's Host header could point the link at another site. */
function appUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  return configured || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
}

export async function sendPasswordReset(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, passwordHash: true, isActive: true },
  });
  // Staff created without an email address have a placeholder that cannot receive mail.
  if (!user?.isActive || user.email.endsWith(".local")) return;

  const base = appUrl();
  if (!base) {
    console.error("[PASSWORD_RESET] Set NEXT_PUBLIC_APP_URL to send reset links.");
    return;
  }
  // After "#", the token never reaches server or proxy logs.
  const link = `${base}/reset-password#${createResetToken(user.id, user.passwordHash)}`;
  const note = `This link works once, for ${RESET_LINK_MINUTES} minutes. If you did not ask for it, ignore this email.`;
  await sendEmail({
    restaurantId: null,
    to: user.email,
    subject: "Reset your TableOS password",
    html: `<p><a href="${link}">Choose a new password</a></p><p>${note}</p>`,
    text: `Choose a new password: ${link}\n\n${note}`,
    logTag: "PASSWORD_RESET",
  });
}

const expired = () =>
  new AppError("This reset link is invalid or has expired. Request a new one.", 400, "INVALID_RESET_LINK");

/** Sets the new password, lifts any lockout and signs the account out everywhere. */
export async function resetPassword(token: string, password: string) {
  const read = readResetToken(token);
  if (!read) throw expired();
  const user = await prisma.user.findUnique({
    where: { id: read.userId },
    select: { id: true, passwordHash: true, isActive: true, restaurantId: true },
  });
  if (!user?.isActive || !read.matches(user.passwordHash)) throw expired();

  const passwordHash = await bcrypt.hash(password, 12);
  // All or nothing: a failure part-way must not use up the link.
  await prisma.$transaction(async (tx) => {
    // Matching the old hash lets only one of two simultaneous requests use the link.
    const { count } = await tx.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash, failedLoginCount: 0, lockedUntil: null, sessionsRevokedAt: new Date() },
    });
    if (!count) throw expired();
    await tx.loginSession.updateMany({
      where: { userId: user.id, endedAt: null },
      data: { endedAt: new Date() },
    });
  });
  if (user.restaurantId) {
    await recordStaffActivitySafe(prisma, {
      restaurantId: user.restaurantId,
      userId: user.id,
      action: "Reset their password by email",
      entityType: "Security",
    });
  }
}
