import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "@/lib/auth.config";
import {
  isPinAuthMode,
  PIN_DEV_USER_ID,
  verifyDevPin,
} from "@/lib/auth-mode";
import { cookies } from "next/headers";
import { DEMO_RETURN_COOKIE } from "@/lib/demo/tokens";
import { endLogins } from "@/services/login-session.service";
import { assertMayTry, verifyDemoEntry, verifyEmailLogin, verifyStaffLogin, type LoginContext } from "@/services/staff-auth.service";
import { loginSchema, pinLoginSchema } from "@/lib/validations/auth";

async function authorizeTraditionalUser(
  credentials: Partial<Record<"email" | "password" | "pin", unknown>>,
  context: LoginContext
) {
  const parsed = loginSchema.safeParse(credentials);
  return parsed.success ? verifyEmailLogin(parsed.data.email, parsed.data.password, context) : null;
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
  trustHost: true,
  events: {
    async signOut(message) {
      // Signing out of a demo session also forgets the way back to the real one.
      (await cookies()).delete(DEMO_RETURN_COOKIE);
      const token = "token" in message ? message.token : null;
      if (token?.id && token.role === "RIDER") {
        const { signedOut } = await import("@/services/delivery/rider-status.service");
        await signedOut(token.id as string).catch(() => console.error("[RIDER_SIGN_OUT_ERROR]"));
      }
      if (token?.id && token.loginId) {
        await endLogins(token.id as string, { id: token.loginId as string });
      }
    },
  },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        pin: { label: "PIN", type: "password" },
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        loginType: { label: "Login Type", type: "text" },
        restaurantCode: { label: "Restaurant Code", type: "text" },
        employeeId: { label: "Employee ID", type: "text" },
        secret: { label: "PIN or Password", type: "password" },
        otp: { label: "Verification code", type: "text" },
        token: { label: "Demo token", type: "text" },
      },
      async authorize(credentials, request) {
        if (!credentials) {
          return null;
        }
        const context = { headers: request.headers, otp: String(credentials.otp ?? "").trim() };
        await assertMayTry(request.headers);

        // Only the server can mint this token; see app/api/demo/session.
        if (credentials.loginType === "demo") {
          return verifyDemoEntry(String(credentials.token ?? ""), context);
        }

        if (credentials.loginType === "staff") {
          return verifyStaffLogin(
            {
              restaurantCode: String(credentials.restaurantCode ?? ""),
              identifier: String(credentials.employeeId ?? ""),
              secret: String(credentials.secret ?? ""),
            },
            context
          );
        }

        if (isPinAuthMode()) {
          return authorizePinUser(credentials);
        }

        return authorizeTraditionalUser(credentials, context);
      },
    }),
  ],
});
