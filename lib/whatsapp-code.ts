import "server-only";
import { isWhatsAppConfigured, sendWhatsAppAlert } from "@/lib/whatsapp";

const templateName = () => process.env.WHATSAPP_OTP_TEMPLATE?.trim() || "";

/** Codes by phone need WhatsApp Cloud API keys and an approved authentication template. */
export const isPhoneCodeConfigured = () => isWhatsAppConfigured() && !!templateName();

export const sendPhoneCode = (restaurantId: string, phone: string, code: string) =>
  sendWhatsAppAlert(restaurantId, `Your code is ${code}`, phone, {
    consentGranted: true,
    template: { name: templateName(), languageCode: process.env.WHATSAPP_OTP_TEMPLATE_LANG, bodyParams: [code], buttonCode: code },
  });
