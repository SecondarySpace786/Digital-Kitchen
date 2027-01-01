export type PaymentProviderId = "stripe" | "safepay" | "payfast";

export type GatewayPaymentStatus =
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED"
  | "REFUNDED";

export interface CheckoutLineItem {
  name: string;
  quantity: number;
  unitAmount: number;
}

export interface CreateCheckoutSessionInput {
  orderId: string;
  orderNumber: string;
  restaurantId: string;
  restaurantName: string;
  currency: string;
  amount: number;
  customerEmail?: string | null;
  items: CheckoutLineItem[];
  successUrl: string;
  cancelUrl: string;
  /** The page this one replaces. */
  replaces?: string | null;
}

export interface CheckoutSessionResult {
  provider: PaymentProviderId;
  sessionId: string;
  checkoutUrl: string;
  isTestMode: boolean;
}

export interface VerifiedPaymentEvent {
  eventId: string;
  provider: PaymentProviderId;
  status: GatewayPaymentStatus;
  providerReference: string;
  orderId?: string | null;
  amount?: number | null;
  currency?: string | null;
  payerEmail?: string | null;
  isTestMode: boolean;
}

export interface PaymentGateway {
  readonly id: PaymentProviderId;
  readonly displayName: string;
  isConfigured(): boolean;
  createCheckoutSession(
    input: CreateCheckoutSessionInput
  ): Promise<CheckoutSessionResult>;
  verifyWebhook(
    rawBody: string,
    signatureHeader: string | null
  ): VerifiedPaymentEvent | null;
  retrieveCheckoutSession?(sessionId: string): Promise<{
    status: GatewayPaymentStatus;
    providerReference: string;
    orderId?: string | null;
    payerEmail?: string | null;
    isTestMode: boolean;
    /** Set while the customer can still pay on this page. */
    openUrl?: string | null;
    amount?: number | null;
  } | null>;
  /** Closes a checkout page, so that nobody can pay on it any more. */
  expireCheckoutSession?(sessionId: string): Promise<void>;
}
