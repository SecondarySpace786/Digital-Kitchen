import "server-only";
import { holdForDemo } from "@/lib/demo/sandbox";

export interface WhatsAppSendResult {
  sent: boolean;
  reason?: string;
}

export interface WhatsAppTemplatePayload {
  name: string;
  languageCode?: string;
  bodyParams?: string[];
  /** The one-time code an authentication template puts behind its copy button. */
  buttonCode?: string;
}

export interface WhatsAppSendOptions {
  /**
   * Required for customer-initiated/outbound messaging outside active sessions
   * to honor Meta WhatsApp Business opt-in & consent policies.
   * Defaults to true for internal staff/admin alerts (WHATSAPP_NOTIFY_TO).
   */
  consentGranted?: boolean;
  /**
   * Optional approved Meta WhatsApp Business template to use instead of plain
   * text (recommended for notifications outside the 24-hour customer window).
   */
  template?: WhatsAppTemplatePayload;
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

/**
 * Sends a WhatsApp notification via Meta WhatsApp Cloud API when
 * WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are configured.
 * Supports both free-form text (within 24h service window / internal alerts)
 * and Meta-approved template messages. Never throws so core flows continue.
 */
export async function sendWhatsAppAlert(
  restaurantId: string,
  message: string,
  toOverride?: string,
  options?: WhatsAppSendOptions
): Promise<WhatsAppSendResult> {
  if (options?.consentGranted === false) {
    return { sent: false, reason: "CONSENT_NOT_GRANTED" };
  }

  const held = await holdForDemo({
    restaurantId,
    channel: "WHATSAPP",
    recipient: toOverride?.trim() || "Restaurant alert number",
    subject: message.split("\n")[0],
    body: message,
  });
  if (held) return { sent: false, reason: "DEMO_SANDBOX" };

  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const recipientsRaw =
    toOverride?.trim() || process.env.WHATSAPP_NOTIFY_TO?.trim();

  if (!token || !phoneNumberId || !recipientsRaw) {
    return { sent: false, reason: "WHATSAPP_NOT_CONFIGURED" };
  }

  const recipients = recipientsRaw
    .split(",")
    .map((num) => num.replace(/\D/g, ""))
    .filter(Boolean);

  if (recipients.length === 0) {
    return { sent: false, reason: "NO_RECIPIENTS" };
  }

  const templateName = options?.template?.name?.trim();
  const defaultLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "en_US";

  try {
    const results = await Promise.all(
      recipients.map(async (to) => {
        const payload = templateName
          ? {
              messaging_product: "whatsapp",
              to,
              type: "template",
              template: {
                name: templateName,
                language: {
                  code: options?.template?.languageCode?.trim() || defaultLang,
                },
                ...(options?.template?.bodyParams?.length
                  ? {
                      components: [
                        {
                          type: "body",
                          parameters: options.template.bodyParams.map(
                            (text) => ({
                              type: "text",
                              text: String(text),
                            })
                          ),
                        },
                        ...(options.template.buttonCode
                          ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: options.template.buttonCode }] }]
                          : []),
                      ],
                    }
                  : {}),
              },
            }
          : {
              messaging_product: "whatsapp",
              to,
              type: "text",
              text: { body: message },
            };

        const res = await fetch(
          `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          }
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.warn("[WHATSAPP_ALERT_FAILED]", res.status, errText);
          return false;
        }
        return true;
      })
    );

    return { sent: results.some(Boolean) };
  } catch (error) {
    console.warn("[WHATSAPP_ALERT_ERROR]", error);
    return { sent: false, reason: "NETWORK_ERROR" };
  }
}

export interface WhatsAppWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        contacts?: Array<{
          profile?: { name?: string };
          wa_id?: string;
        }>;
        messages?: Array<{
          from?: string;
          id?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string; payload?: string };
          interactive?: {
            type?: string;
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string };
          };
        }>;
        statuses?: Array<{
          id?: string;
          status?: "sent" | "delivered" | "read" | "failed" | string;
          timestamp?: string;
          recipient_id?: string;
          errors?: Array<{
            code?: number;
            title?: string;
            message?: string;
          }>;
        }>;
      };
    }>;
  }>;
}

/**
 * Verifies Meta WhatsApp Cloud API GET webhook subscription parameters.
 */
export function verifyWhatsAppWebhookChallenge(params: {
  mode: string | null;
  token: string | null;
  challenge: string | null;
}): { ok: true; challenge: string } | { ok: false; reason: string } {
  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (!expectedToken) {
    console.warn("[WHATSAPP_WEBHOOK_VERIFY_TOKEN_MISSING]");
    return { ok: false, reason: "VERIFY_TOKEN_NOT_CONFIGURED" };
  }

  if (
    params.mode === "subscribe" &&
    params.token &&
    params.challenge &&
    params.token === expectedToken
  ) {
    return { ok: true, challenge: params.challenge };
  }

  return { ok: false, reason: "INVALID_VERIFY_TOKEN" };
}

/**
 * Processes incoming Meta WhatsApp Cloud API webhook events (messages & statuses).
 * Designed to be fast and non-throwing so Meta receives an immediate 200 OK.
 */
export function processWhatsAppWebhookPayload(
  payload: WhatsAppWebhookPayload
): { messagesCount: number; statusesCount: number } {
  let messagesCount = 0;
  let statusesCount = 0;

  if (payload.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) {
    return { messagesCount, statusesCount };
  }

  for (const entry of payload.entry) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      if (Array.isArray(value.messages)) {
        for (const msg of value.messages) {
          messagesCount += 1;
          const preview =
            msg.text?.body ??
            msg.button?.text ??
            msg.interactive?.button_reply?.title ??
            msg.interactive?.list_reply?.title ??
            `[${msg.type ?? "unknown"}]`;
          console.info("[WHATSAPP_INCOMING_MESSAGE]", {
            from: msg.from,
            id: msg.id,
            type: msg.type,
            preview: preview.slice(0, 120),
          });
        }
      }

      if (Array.isArray(value.statuses)) {
        for (const st of value.statuses) {
          statusesCount += 1;
          if (st.status === "failed") {
            console.warn("[WHATSAPP_MESSAGE_FAILED]", {
              id: st.id,
              recipientId: st.recipient_id,
              errors: st.errors,
            });
          } else {
            console.info("[WHATSAPP_MESSAGE_STATUS]", {
              id: st.id,
              status: st.status,
              recipientId: st.recipient_id,
            });
          }
        }
      }
    }
  }

  return { messagesCount, statusesCount };
}
