import "server-only";
import nodemailer from "nodemailer";
import {
  maskEmails,
  sanitizeDisplayName,
  unsubscribeHeaders,
  type EmailProvider,
} from "@/lib/mail/types";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const NETWORK_CODES = new Set(["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS"]);

interface SmtpError {
  code?: string;
  responseCode?: number;
  message?: string;
}

function readConfig() {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!user || !pass) return null;

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = (process.env.SMTP_SECURE?.trim() || String(port === 465)) === "true";
  return { host, port, secure, auth: { user, pass } };
}

export function createSmtpTransport() {
  const config = readConfig();
  if (!config) return null;
  return nodemailer.createTransport({
    ...config,
    // Never send the password over an unencrypted connection.
    requireTLS: !config.secure && !LOOPBACK_HOSTS.has(config.host),
    // A payment request waits for the send, so a stalled server must fail fast.
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });
}

function toFailureReason({ code, responseCode, message = "" }: SmtpError): string {
  if (code === "EAUTH") return "AUTH_FAILED";
  if (/5\.4\.5|sending limit|rate limit/i.test(message) || responseCode === 421) {
    return "RATE_LIMITED";
  }
  if (code === "EENVELOPE" && responseCode && responseCode >= 500) {
    return "INVALID_RECIPIENT";
  }
  if (code && NETWORK_CODES.has(code)) return "NETWORK_ERROR";
  return "PROVIDER_ERROR";
}

export const smtpProvider: EmailProvider = {
  isConfigured: () => readConfig() !== null,

  async send({ to, subject, html, text, fromName, logTag, unsubscribeUrl, attachments }) {
    const transport = createSmtpTransport();
    if (!transport) return { sent: false, reason: "EMAIL_NOT_CONFIGURED" };

    try {
      const info = await transport.sendMail({
        // Gmail only sends as the signed-in account, so only the name can vary.
        from: {
          name:
            sanitizeDisplayName(fromName) ||
            sanitizeDisplayName(process.env.SMTP_FROM_NAME) ||
            "Digital Restaurant",
          address: process.env.SMTP_USER!.trim(),
        },
        // The object form stops a comma in the value from adding recipients.
        to: { name: "", address: to },
        subject,
        html,
        text,
        headers: unsubscribeHeaders(unsubscribeUrl),
        attachments: attachments?.map((a) => ({ filename: a.name, contentType: a.type, content: Buffer.from(a.content) })),
      });
      return { sent: true, messageId: info.messageId };
    } catch (error) {
      const failure = error as SmtpError;
      console.warn(
        `[${logTag}_FAILED]`,
        failure.code ?? "UNKNOWN",
        maskEmails(failure.message ?? "")
      );
      return { sent: false, reason: toFailureReason(failure) };
    } finally {
      transport.close();
    }
  },
};
