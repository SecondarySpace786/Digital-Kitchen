export interface WhatsAppSendResult {
  sent: boolean;
  reason?: string;
}

/**
 * Sends a WhatsApp text notification via Meta WhatsApp Cloud API when
 * WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_NOTIFY_TO
 * are configured. Never throws so core order/request flows are never blocked.
 */
export async function sendWhatsAppAlert(
  message: string,
  toOverride?: string
): Promise<WhatsAppSendResult> {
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

  try {
    const results = await Promise.all(
      recipients.map(async (to) => {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to,
              type: "text",
              text: { body: message },
            }),
          }
        );
        return res.ok;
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
