import type { UserRole } from "@prisma/client";
import type { DefaultSession } from "next-auth";
import type { AuthMode } from "@/lib/auth-mode";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      authMode: AuthMode;
      restaurantId: string | null;
      restaurantSlug: string | null;
      restaurantName: string | null;
      authAt?: number;
      loginId?: string;
    } & DefaultSession["user"];
  }

  interface User {
    loginId?: string;
    id: string;
    role: UserRole;
    authMode?: AuthMode;
    restaurantId: string | null;
    restaurantSlug: string | null;
    restaurantName: string | null;
  }
}
