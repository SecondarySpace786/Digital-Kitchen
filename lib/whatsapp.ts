export interface WhatsAppSendResult {
  sent: boolean;
  reason?: string;
}

export interface WhatsAppTemplatePayload {
  name: string;
  languageCode?: string;
  bodyParams?: string[];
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
  message: string,
  toOverride?: string,
  options?: WhatsAppSendOptions
): Promise<WhatsAppSendResult> {
  if (options?.consentGranted === false) {
    return { sent: false, reason: "CONSENT_NOT_GRANTED" };
  }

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

/**
 * Builds a wa.me deep link for instant 1-click WhatsApp sharing without API keys.
 */
export function buildWhatsAppShareUrl(message: string, phone?: string | null) {
  const digits = phone ? phone.replace(/\D/g, "") : "";
  const encoded = encodeURIComponent(message);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
