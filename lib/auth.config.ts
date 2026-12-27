import type { NextAuthConfig } from "next-auth";
import type { UserRole } from "@prisma/client";
import { isPinAuthMode, type AuthMode } from "@/lib/auth-mode";
import { getRoleLandingRoute } from "@/lib/rbac";

// Local development only: production must set AUTH_SECRET, or signing in fails.
const DEFAULT_AUTH_SECRET =
  process.env.NODE_ENV === "production"
    ? undefined
    : "tableos-dev-secret-change-in-production-9f4c2a8e1b7d3e6f";

export const authSecret =
  process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || DEFAULT_AUTH_SECRET;

/**
 * Edge-compatible Auth.js configuration used by proxy/middleware and shared with lib/auth.ts.
 */
export const authConfig = {
  secret: authSecret,
  trustHost: true,
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = user.role;
        token.authMode = user.authMode ?? "traditional";
        token.restaurantId = user.restaurantId;
        token.restaurantSlug = user.restaurantSlug;
        token.restaurantName = user.restaurantName;
        token.authAt = Date.now();
        token.loginId = user.loginId;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = (token.id as string) ?? "";
        session.user.role = token.role as UserRole;
        session.user.authMode = (token.authMode as AuthMode) ?? "traditional";
        session.user.restaurantId = (token.restaurantId as string | null) ?? null;
        session.user.restaurantSlug =
          (token.restaurantSlug as string | null) ?? null;
        session.user.restaurantName =
          (token.restaurantName as string | null) ?? null;
        session.user.authAt = (token.authAt as number | undefined) ?? 0;
        session.user.loginId = token.loginId as string | undefined;
      }
      return session;
    },
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isLoggedIn = Boolean(auth?.user);
      const role = auth?.user?.role;
      const pinMode = isPinAuthMode();

      if (pinMode) {
        if (pathname === "/") {
          return Response.redirect(
            new URL(isLoggedIn ? "/dashboard" : "/login", request.nextUrl)
          );
        }
        return true;
      }

      if (pathname.startsWith("/dashboard") || pathname.startsWith("/kds")) {
        if (!isLoggedIn) return false;
        if (!pinMode && role === "SUPER_ADMIN") {
          return Response.redirect(new URL("/admin", request.nextUrl));
        }
        return true;
      }

      if (pathname.startsWith("/admin")) {
        if (!isLoggedIn) return false;
        if (role !== "SUPER_ADMIN") {
          return Response.redirect(new URL("/dashboard", request.nextUrl));
        }
        return true;
      }

      if (
        (pathname === "/login" || pathname === "/register") &&
        isLoggedIn
      ) {
        const destination =
          !pinMode && role === "SUPER_ADMIN"
            ? "/admin"
            : role
              ? getRoleLandingRoute(role)
              : "/dashboard";
        return Response.redirect(new URL(destination, request.nextUrl));
      }

      return true;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
