import "server-only";
import {
  maskEmails,
  sanitizeDisplayName,
  unsubscribeHeaders,
  type EmailProvider,
} from "@/lib/mail/types";

const apiKey = () => process.env.RESEND_API_KEY?.trim();

function fromAddress(displayName?: string): string {
  const configured =
    process.env.EMAIL_FROM?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "TableOS <onboarding@resend.dev>";
  const name = sanitizeDisplayName(displayName);
  if (!name) return configured;
  const address = configured.match(/<([^>]+)>/)?.[1] ?? configured;
  return `"${name}" <${address}>`;
}

function toFailureReason(status: number, message: string): string {
  if (status === 429) return "RATE_LIMITED";
  if (status === 403 && /testing emails|not verified/i.test(message)) {
    return "SENDER_NOT_VERIFIED";
  }
  if (status === 422 && /\bto\b|recipient/i.test(message)) return "INVALID_RECIPIENT";
  return "PROVIDER_ERROR";
}

export const resendProvider: EmailProvider = {
  isConfigured: () => Boolean(apiKey()),

  async send({ to, subject, html, text, fromName, logTag, unsubscribeUrl, attachments }) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from: fromAddress(fromName), to: [to], subject, html, text, headers: unsubscribeHeaders(unsubscribeUrl), attachments: attachments?.map((a) => ({ filename: a.name, content: Buffer.from(a.content).toString("base64"), content_type: a.type })) }),
        signal: AbortSignal.timeout(attachments?.length ? 30_000 : 10_000),
      });

      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };
      if (!res.ok) {
        const message = body.message ?? "";
        console.warn(`[${logTag}_FAILED]`, res.status, maskEmails(message));
        return { sent: false, reason: toFailureReason(res.status, message) };
      }

      return { sent: true, messageId: body.id };
    } catch (error) {
      console.warn(
        `[${logTag}_ERROR]`,
        error instanceof Error ? error.message : "Unknown error"
      );
      return { sent: false, reason: "NETWORK_ERROR" };
    }
  },
};
