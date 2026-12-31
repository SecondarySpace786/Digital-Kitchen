export interface OutgoingEmail {
  /** The sending restaurant, so demo mail is held back. Null for platform mail. */
  restaurantId: string | null;
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  logTag: string;
  /** Lets mail apps offer their own unsubscribe button. */
  unsubscribeUrl?: string;
  attachments?: { name: string; type: string; content: Uint8Array }[];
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

/** Mail apps call this address themselves, so it must work without opening a page. */
export const unsubscribeHeaders = (url?: string): Record<string, string> =>
  url?.startsWith("https://")
    ? { "List-Unsubscribe": `<${url.replace("/unsubscribe/", "/api/public/unsubscribe/")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    : {};

export const maskEmails = (value: string) =>
  value.replace(/[^\s@()<>"']+@/g, "***@");
