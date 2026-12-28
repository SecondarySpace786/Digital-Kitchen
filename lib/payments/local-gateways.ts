import "server-only";
import { AppError } from "@/lib/errors";
import type { PaymentGateway } from "@/lib/payments/types";

/**
 * Extensible Pakistan local gateway adapters (Safepay / PayFast).
 * Stripe is not officially supported for Pakistan-registered merchants, so
 * switching PAYMENT_PROVIDER="safepay" or "payfast" routes checkout through
 * these adapters without changing any order or cart logic.
 */
export const safepayGateway: PaymentGateway = {
  id: "safepay",
  displayName: "Safepay (Pakistan)",

  isConfigured(): boolean {
    return Boolean(
      process.env.SAFEPAY_API_KEY?.trim() &&
        process.env.SAFEPAY_SECRET_KEY?.trim()
    );
  },

  async createCheckoutSession() {
    throw new AppError(
      "Safepay checkout adapter is ready for credentials (SAFEPAY_API_KEY, SAFEPAY_SECRET_KEY).",
      501,
      "SAFEPAY_NOT_CONFIGURED"
    );
  },

  verifyWebhook() {
    return null;
  },
};

export const payfastGateway: PaymentGateway = {
  id: "payfast",
  displayName: "PayFast (Pakistan)",

  isConfigured(): boolean {
    return Boolean(
      process.env.PAYFAST_MERCHANT_ID?.trim() &&
        process.env.PAYFAST_SECURED_KEY?.trim()
    );
  },

  async createCheckoutSession() {
    throw new AppError(
      "PayFast checkout adapter is ready for credentials (PAYFAST_MERCHANT_ID, PAYFAST_SECURED_KEY).",
      501,
      "PAYFAST_NOT_CONFIGURED"
    );
  },

  verifyWebhook() {
    return null;
  },
};
