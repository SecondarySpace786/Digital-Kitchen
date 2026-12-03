import { formatCurrency } from "@/lib/utils";

export interface ReceiptEmailParams {
  to: string;
  restaurantName: string;
  currency: string;
  receiptNumber: string;
  orderNumber: string;
  amount: number;
  tipAmount: number;
  totalPaid: number;
  method: string;
  splitLabel?: string | null;
  tableNumber?: string | null;
}

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Sends a digital payment receipt via Resend REST API when RESEND_API_KEY is
 * configured. Never throws so payment recording always succeeds cleanly.
 */
export async function sendDigitalReceiptEmail(
  params: ReceiptEmailParams
): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, reason: "EMAIL_NOT_CONFIGURED" };
  }

  const from =
    process.env.EMAIL_FROM?.trim() || "TableOS Receipts <onboarding@resend.dev>";

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f8f7f4; color: #18181b;">
      <div style="background: #ffffff; border: 1px solid #e4e4e7; border-radius: 16px; padding: 24px;">
        <p style="margin: 0; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #d97706;">
          ${escapeHtml(params.restaurantName)}
        </p>
        <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 800; color: #18181b;">
          Digital Payment Receipt
        </h1>
        <p style="margin: 4px 0 16px; font-size: 13px; color: #71717a;">
          Receipt #${escapeHtml(params.receiptNumber)} &middot; Order ${escapeHtml(params.orderNumber)}
          ${params.tableNumber ? ` &middot; Table ${escapeHtml(params.tableNumber)}` : ""}
        </p>

        <div style="border-top: 1px solid #f4f4f5; border-bottom: 1px solid #f4f4f5; padding: 14px 0; font-size: 13px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
            <span style="color: #52525b;">Bill Payment</span>
            <strong>${escapeHtml(formatCurrency(params.amount, params.currency))}</strong>
          </div>
          ${
            params.tipAmount > 0
              ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                  <span style="color: #52525b;">Tip</span>
                  <strong>${escapeHtml(formatCurrency(params.tipAmount, params.currency))}</strong>
                </div>`
              : ""
          }
          <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
            <span style="color: #52525b;">Payment Method</span>
            <strong>${escapeHtml(params.method.replaceAll("_", " "))}</strong>
          </div>
          ${
            params.splitLabel
              ? `<div style="display: flex; justify-content: space-between;">
                  <span style="color: #52525b;">Split Label</span>
                  <strong>${escapeHtml(params.splitLabel)}</strong>
                </div>`
              : ""
          }
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 14px; font-size: 16px;">
          <span style="font-weight: 700;">Total Paid</span>
          <strong style="color: #059669;">${escapeHtml(formatCurrency(params.totalPaid, params.currency))}</strong>
        </div>

        <p style="margin: 20px 0 0; font-size: 11px; color: #a1a1aa; text-align: center;">
          Thank you for dining with ${escapeHtml(params.restaurantName)}!
        </p>
      </div>
    </div>
  `;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: `Receipt ${params.receiptNumber} — ${params.restaurantName}`,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn("[EMAIL_RECEIPT_FAILED]", res.status, errText);
      return { sent: false, reason: "PROVIDER_ERROR" };
    }

    return { sent: true };
  } catch (error) {
    console.warn("[EMAIL_RECEIPT_ERROR]", error);
    return { sent: false, reason: "NETWORK_ERROR" };
  }
}
