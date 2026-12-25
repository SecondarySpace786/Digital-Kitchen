/** Receipt email delivery state, shared by the server and the browser. */
export type ReceiptDeliveryStatus =
  | "NOT_REQUESTED"
  | "SENDING"
  | "ACCEPTED"
  | "DELIVERED"
  | "FAILED";

export interface ReceiptDelivery {
  status: ReceiptDeliveryStatus;
  recipient: string | null;
  reason?: string;
}

const FAILURE_MESSAGES: Record<string, string> = {
  EMAIL_NOT_CONFIGURED: "Email sending is not set up for this restaurant yet.",
  AUTH_FAILED:
    "The restaurant's email sign-in failed. Please tell a staff member.",
  SENDER_NOT_VERIFIED:
    "The restaurant's email sender is not verified, so this address cannot receive mail yet.",
  INVALID_RECIPIENT: "The email provider rejected this address. Please check it.",
  RATE_LIMITED: "Too many emails were sent just now. Try again shortly.",
  NETWORK_ERROR: "The email service could not be reached. Try again.",
  BOUNCED: "The message bounced back. Please check the address.",
};

export function describeDelivery(delivery: ReceiptDelivery): string {
  const { status, recipient, reason } = delivery;
  switch (status) {
    case "NOT_REQUESTED":
      return recipient
        ? "There is no delivery record for this receipt. You can send it again."
        : "No receipt email was requested.";
    case "SENDING":
      return `Sending the receipt to ${recipient}…`;
    case "ACCEPTED":
      return `Receipt accepted for delivery to ${recipient}. It can take a few minutes; check spam too.`;
    case "DELIVERED":
      return `Receipt delivered to ${recipient}.`;
    case "FAILED":
      return `Receipt not sent to ${recipient}. ${
        FAILURE_MESSAGES[reason ?? ""] ?? "The email provider returned an error."
      }`;
  }
}
