import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { authConfig } from "@/lib/auth.config";
import {
  isPinAuthMode,
  PIN_DEV_USER_ID,
  verifyDevPin,
} from "@/lib/auth-mode";
import { loginSchema, pinLoginSchema } from "@/lib/validations/auth";

/**
 * Preserved traditional email/password credential verifier (PostgreSQL + bcrypt).
 * Used automatically when AUTH_MODE is switched back to "traditional".
 */
async function authorizeTraditionalUser(
  credentials: Partial<Record<"email" | "password" | "pin", unknown>>
) {
  const parsed = loginSchema.safeParse(credentials);
  if (!parsed.success) {
    return null;
  }

  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      restaurant: {
        select: {
          id: true,
          slug: true,
          name: true,
          isActive: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  if (user.role !== "SUPER_ADMIN") {
    if (!user.restaurant || !user.restaurant.isActive) {
      return null;
    }
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    return null;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    authMode: "traditional" as const,
    restaurantId: user.restaurant?.id ?? null,
    restaurantSlug: user.restaurant?.slug ?? null,
    restaurantName: user.restaurant?.name ?? null,
  };
}

/**
 * Temporary development PIN verifier. Performs zero database queries so login works
 * without PostgreSQL or restaurant registration.
 */
function authorizePinUser(
  credentials: Partial<Record<"email" | "password" | "pin", unknown>>
) {
  const parsed = pinLoginSchema.safeParse(credentials);
  if (!parsed.success) {
    return null;
  }

  if (!verifyDevPin(parsed.data.pin)) {
    return null;
  }

  return {
    id: PIN_DEV_USER_ID,
    name: "Restaurant Manager",
    email: "pin-access@tableos.local",
    role: "OWNER" as const,
    authMode: "pin" as const,
    restaurantId: null,
    restaurantSlug: null,
    restaurantName: "Smart Restaurant OS",
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  secret:
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "tableos-dev-secret-change-in-production-9f4c2a8e1b7d3e6f",
  trustHost: true,
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        pin: { label: "PIN", type: "password" },
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials) {
          return null;
        }

        if (isPinAuthMode()) {
          return authorizePinUser(credentials);
        }

        return authorizeTraditionalUser(credentials);
      },
    }),
  ],
});
