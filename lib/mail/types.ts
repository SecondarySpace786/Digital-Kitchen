export interface OutgoingEmail {
  /** The sending restaurant, so demo mail is held back. Null for platform mail. */
  restaurantId: string | null;
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  logTag: string;
}

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
}

export interface EmailProvider {
  isConfigured(): boolean;
  /** Resolves with the outcome instead of throwing. `sent` means the provider accepted it. */
  send(email: OutgoingEmail): Promise<EmailSendResult>;
}

export const sanitizeDisplayName = (name?: string) =>
  name?.replace(/["<>,\r\n\\]/g, "").trim() ?? "";

export const maskEmails = (value: string) =>
  value.replace(/[^\s@()<>"']+@/g, "***@");
