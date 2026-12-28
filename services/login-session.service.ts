import "server-only";
import { describeDevice } from "@/lib/device";
import { prisma } from "@/lib/prisma";
import { clientIp } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";

const origin = (headers: Headers) => ({
  ipAddress: clientIp(headers),
  userAgent: headers.get("user-agent")?.slice(0, 300) ?? null,
});

async function warnAboutNewDevice(email: string, userAgent: string | null) {
  await sendEmail({
    restaurantId: null,
    to: email,
    subject: "New sign-in to your TableOS account",
    html: `<p>Your account was just signed in from <b>${describeDevice(userAgent)}</b>.</p>
<p>If this was not you, open Account Security, sign out other devices and change your password.</p>`,
    logTag: "NEW_DEVICE_SIGN_IN",
  });
}

/** Records a successful sign-in and returns the id carried by its session token. */
export async function startLogin(user: { id: string; email: string }, headers: Headers) {
  const details = origin(headers);
  const [earlier, sameDevice] = await Promise.all([
    prisma.loginSession.count({ where: { userId: user.id, success: true } }),
    prisma.loginSession.count({
      where: { userId: user.id, success: true, userAgent: details.userAgent },
    }),
  ]);
  const login = await prisma.loginSession.create({ data: { userId: user.id, ...details } });
  if (earlier > 0 && sameDevice === 0 && !user.email.endsWith(".local")) {
    await warnAboutNewDevice(user.email, details.userAgent);
  }
  return login.id;
}

export async function recordFailedLogin(userId: string, headers: Headers) {
  await prisma.loginSession.create({
    data: { userId, success: false, endedAt: new Date(), ...origin(headers) },
  });
}

/** True while the session has not been ended. Refreshes "last seen" at most every 5 minutes. */
export async function isLoginActive(loginId: string) {
  const login = await prisma.loginSession.findUnique({
    where: { id: loginId },
    select: { endedAt: true, lastSeenAt: true },
  });
  if (!login || login.endedAt) return false;
  if (Date.now() - login.lastSeenAt.getTime() > 5 * 60_000) {
    await prisma.loginSession.update({ where: { id: loginId }, data: { lastSeenAt: new Date() } });
  }
  return true;
}

export async function endLogins(userId: string, filter: { id?: string; exceptId?: string }) {
  await prisma.loginSession.updateMany({
    where: {
      userId,
      endedAt: null,
      ...(filter.id ? { id: filter.id } : {}),
      ...(filter.exceptId ? { id: { not: filter.exceptId } } : {}),
    },
    data: { endedAt: new Date() },
  });
}

export async function listLogins(userId: string, currentId: string | undefined) {
  const logins = await prisma.loginSession.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  // Tokens last seven days, so older sessions can no longer be in use.
  const oldestLive = Date.now() - 7 * 86_400_000;
  return logins.map((login) => ({
    id: login.id,
    device: describeDevice(login.userAgent),
    ipAddress: login.ipAddress,
    success: login.success,
    current: login.id === currentId,
    active: !login.endedAt && login.createdAt.getTime() > oldestLive,
    createdAt: login.createdAt.toISOString(),
    lastSeenAt: login.lastSeenAt.toISOString(),
  }));
}
