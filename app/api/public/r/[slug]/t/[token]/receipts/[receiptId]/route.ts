import { requestCookies } from "@/lib/guest-cookie";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { resendReceiptSchema } from "@/lib/validations/receipt";
import { renderGuestReceipt, resendGuestReceipt } from "@/services/receipt.service";

type Params = { slug: string; token: string; receiptId: string };

/** The receipt as a printable page, or as a PDF with ?format=pdf. */
export const GET = route<Params>((request, { slug, token, receiptId }) =>
  renderGuestReceipt(slug, token, receiptId, request.nextUrl.searchParams.get("format") === "pdf", requestCookies(request)),
);

/** Re-sends the receipt email only; no payment is created or changed. */
export const POST = route<Params>(async (request, { slug, token, receiptId }) => {
  await assertSharedLimit(`receipt:${clientIp(request.headers)}`, 10, 10 * 60_000);
  const { email } = resendReceiptSchema.parse(await request.json());
  return resendGuestReceipt(slug, token, receiptId, email, requestCookies(request));
});
