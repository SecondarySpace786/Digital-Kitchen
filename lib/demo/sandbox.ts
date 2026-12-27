import { isDemoEmail, isDemoRestaurantSlug } from "@/lib/demo/config";

export interface DemoSandboxCheck {
  blocked: boolean;
  reason?: string;
}

/**
 * Ensures demo emails never leave the system via Resend or SMTP.
 */
export function checkEmailSandbox(to?: string | null, restaurantSlug?: string | null): DemoSandboxCheck {
  if (isDemoEmail(to) || isDemoRestaurantSlug(restaurantSlug)) {
    return { blocked: true, reason: "DEMO_SANDBOX_BLOCKED" };
  }
  return { blocked: false };
}

/**
 * Ensures demo workspaces never dispatch real WhatsApp messages.
 */
export function checkWhatsAppSandbox(to?: string | null, restaurantSlug?: string | null): DemoSandboxCheck {
  if (isDemoRestaurantSlug(restaurantSlug)) {
    return { blocked: true, reason: "DEMO_SANDBOX_BLOCKED" };
  }
  if (to && /^\+923000000/.test(to.replace(/\D/g, ""))) {
    return { blocked: true, reason: "DEMO_SANDBOX_BLOCKED" };
  }
  return { blocked: false };
}
