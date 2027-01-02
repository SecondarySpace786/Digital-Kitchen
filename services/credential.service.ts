import "server-only";
import bcrypt from "bcryptjs";
import { recordStaffActivitySafe } from "@/lib/activity";
import { getPublicAppUrl } from "@/lib/app-url";
import { LOCKED_PASSWORD } from "@/lib/backup/database";
import { sendEmail } from "@/lib/email";
import { contactEmail } from "@/lib/employee";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { createToken, readToken } from "@/lib/signed-token";
import { endLogins } from "@/services/login-session.service";
import { assertMayManageAccount, type Actor } from "@/lib/staff-guard";
import type { CredentialInput } from "@/lib/validations/employee";

const HASH_ROUNDS = 12;
const INVITE_HOURS = 48;

type Secrets = Pick<CredentialInput, "pin" | "password">;

const hash = (value: string) => bcrypt.hash(value, HASH_ROUNDS);

/** Columns for a new account. A method without a secret is left switched off. */
export async function credentialData({ pin, password }: Secrets) {
  return {
    passwordHash: password ? await hash(password) : LOCKED_PASSWORD,
    pinHash: pin ? await hash(pin) : null,
  };
}

/** Catches a browser filling the signed-in owner's password into an employee form. */
export async function assertNotOwnPassword(actor: Actor, password: string) {
  const own = await prisma.user.findUnique({ where: { id: actor.userId }, select: { passwordHash: true } });
  if (own && (await bcrypt.compare(password, own.passwordHash))) {
    throw new AppError("That is your own password. Choose a different one for the employee.", 400);
  }
}

async function findTarget(actor: Actor, id: string) {
  const target = await prisma.user.findFirst({ where: { id, restaurantId: actor.restaurantId } });
  if (!target) throw new NotFoundError("Staff member not found.");
  if (target.id !== actor.userId) await assertMayManageAccount(actor, target);
  return target;
}

const log = (actor: Actor, userId: string, action: string) =>
  recordStaffActivitySafe(prisma, {
    restaurantId: actor.restaurantId,
    userId: actor.userId,
    action,
    entityType: "User",
    entityId: userId,
  });

/** Replaces the given secrets, unlocks the account and signs the employee out. */
export async function setCredentials(actor: Actor, targetId: string, input: CredentialInput) {
  const target = await findTarget(actor, targetId);
  const { pin, password, mustChangeCredential } = input;
  // Account security asks for the current password first; this form does not.
  if (password && target.id === actor.userId) throw new ForbiddenError("Change your own password under Account security.");
  if (!pin && !password) throw new AppError("Enter a new PIN or password.", 400);
  if (password) await assertNotOwnPassword(actor, password);

  await prisma.user.update({
    where: { id: target.id },
    data: {
      ...(password ? { passwordHash: await hash(password) } : {}),
      ...(pin ? { pinHash: await hash(pin) } : {}),
      mustChangeCredential,
      failedLoginCount: 0,
      lockedUntil: null,
      sessionsRevokedAt: new Date(),
    },
  });
  await log(actor, target.id, `Reset sign-in details for "${target.name}"`);
}

export async function revokeSessions(actor: Actor, targetId: string) {
  const target = await findTarget(actor, targetId);
  await prisma.user.update({ where: { id: target.id }, data: { sessionsRevokedAt: new Date() } });
  await log(actor, target.id, `Signed "${target.name}" out of every device`);
}

/** Anything that changes the account's secrets or sessions invalidates old links. */
const linkBinding = (user: { passwordHash: string; pinHash: string | null; sessionsRevokedAt: Date | null }) =>
  `${user.passwordHash}|${user.pinHash}|${user.sessionsRevokedAt?.getTime()}`;

export async function sendInvitation(actor: Actor, targetId: string) {
  const target = await findTarget(actor, targetId);
  const to = contactEmail(target.email);
  const appUrl = getPublicAppUrl();
  if (!to) throw new AppError("Add an email address before sending an invitation.", 400);
  if (!target.isActive) throw new AppError("Activate the account before inviting.", 400);
  if (!appUrl) return { sent: false, reason: "Set NEXT_PUBLIC_APP_URL to your public address." };

  const token = createToken(target.id, Date.now() + INVITE_HOURS * 3_600_000, linkBinding(target));
  const link = `${appUrl}/activate/${token}`;
  const venue = actor.restaurantName ?? "your restaurant";
  const id = target.employeeCode ?? "";
  const lines = [
    `You have been invited to ${venue}'s staff workspace.`,
    `Employee ID: ${id}`,
    `Restaurant code: ${actor.restaurantSlug}`,
  ];
  const result = await sendEmail({
    restaurantId: actor.restaurantId,
    to,
    subject: `Set up your ${venue} staff account`,
    text: `${lines.join("\n")}\n\nChoose your sign-in details (link valid ${INVITE_HOURS} hours):\n${link}`,
    html: `${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}<p><a href="${escapeHtml(link)}">Choose your sign-in details</a> (valid ${INVITE_HOURS} hours)</p>`,
    fromName: venue,
    logTag: "STAFF_INVITE",
  });
  if (result.sent) await log(actor, target.id, `Invited "${target.name}" by email`);
  return result.sent ? { sent: true } : { sent: false, reason: result.reason ?? "Email is not configured." };
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function findInvitee(token: string) {
  const parsed = readToken(token);
  if (!parsed) return null;
  const user = await prisma.user.findUnique({
    where: { id: parsed.subject },
    include: { restaurant: { select: { slug: true, name: true } } },
  });
  return user?.isActive && parsed.matches(linkBinding(user)) ? user : null;
}

export async function describeInvitation(token: string) {
  const user = await findInvitee(token);
  return user && { name: user.name, employeeCode: user.employeeCode, restaurant: user.restaurant };
}

/** Single use: setting the secrets changes what the link was signed against. */
export async function activateAccount(token: string, { pin, password }: Secrets) {
  const user = await findInvitee(token);
  if (!user) throw new ForbiddenError("This invitation link is invalid or has expired.");
  if (!pin && !password) throw new AppError("Choose a PIN or a password.", 400);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(password ? { passwordHash: await hash(password) } : {}),
      ...(pin ? { pinHash: await hash(pin) } : {}),
      mustChangeCredential: false,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  return { restaurantSlug: user.restaurant?.slug ?? null };
}

/** The forced change after signing in with a secret someone else chose. */
export async function changeOwnCredentials(userId: string, loginId: string | undefined, { pin, password }: Secrets) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.isActive) throw new ForbiddenError("This account is not active.");
  const hasPassword = user.passwordHash !== LOCKED_PASSWORD;
  if ((user.pinHash && !pin) || (hasPassword && !password)) {
    throw new AppError("Choose a new value for each way you sign in.", 400);
  }
  const reused =
    (pin && user.pinHash && (await bcrypt.compare(pin, user.pinHash))) ||
    (password && hasPassword && (await bcrypt.compare(password, user.passwordHash)));
  if (reused) throw new AppError("Choose something different from what you were given.", 400);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(password ? { passwordHash: await hash(password) } : {}),
      ...(pin ? { pinHash: await hash(pin) } : {}),
      mustChangeCredential: false,
    },
  });
  await endLogins(userId, { exceptId: loginId });
}
