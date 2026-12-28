import "server-only";
import { resendProvider } from "@/lib/mail/resend";
import { smtpProvider } from "@/lib/mail/smtp";
import type { EmailProvider } from "@/lib/mail/types";

const PROVIDERS: Record<string, EmailProvider> = {
  resend: resendProvider,
  smtp: smtpProvider,
};

/** Resend is the default. An unrecognised name selects nothing rather than guessing. */
export function getEmailProvider(): EmailProvider | null {
  const name = process.env.EMAIL_PROVIDER?.trim().toLowerCase() || "resend";
  return PROVIDERS[name] ?? null;
}
