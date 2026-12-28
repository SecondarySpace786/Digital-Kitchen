/** A wa.me link that opens WhatsApp with the message filled in; needs no API keys. */
export function buildWhatsAppShareUrl(message: string, phone?: string | null) {
  const digits = phone?.replace(/\D/g, "") ?? "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
