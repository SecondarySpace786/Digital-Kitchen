/** Individual settings, so search can point at the category that holds them. */
export interface SettingEntry {
  label: string;
  section: string;
  view?: string;
  keywords?: string;
}

export const SETTINGS_INDEX: SettingEntry[] = [
  { label: "Restaurant name, logo and cover", section: "general", keywords: "profile branding description banner" },
  { label: "Contact email, phone and address", section: "general", keywords: "location" },
  { label: "Opening hours", section: "general", keywords: "timings days closing" },
  { label: "Guest Wi-Fi", section: "general", keywords: "ssid password internet" },
  { label: "Light and dark theme", section: "general", keywords: "appearance colour" },
  { label: "Animations and motion", section: "general", keywords: "speed loader reduced" },
  { label: "Plan and subscription", section: "general", keywords: "tier usage billing" },
  { label: "Booking and waitlist rules", section: "orders", keywords: "reservation slot party size online" },
  { label: "Table sessions and QR ordering", section: "orders", keywords: "shared table security mode" },
  { label: "Waiting time alerts", section: "orders", keywords: "minutes warning critical" },
  { label: "Public reviews and page size", section: "orders", keywords: "feedback pagination" },
  { label: "Guest ordering, group orders and bill splitting", section: "experience", keywords: "qr shared table participants" },
  { label: "Guest languages and welcome message", section: "experience", keywords: "urdu roman english" },
  { label: "Waiter requests, games and reviews", section: "experience", keywords: "service call water bill" },
  { label: "Complaints from reviews", section: "experience", keywords: "detection gemini low rating stars" },
  { label: "Returning customers and staff alerts", section: "experience", keywords: "recognition attention kitchen delivery booking pos" },
  { label: "Escalation, follow-up and compensation limit", section: "experience", keywords: "complaint recovery overdue approval" },
  { label: "Earning points and expiry", section: "loyalty", keywords: "loyalty rate per order spend minimum" },
  { label: "Paying with points", section: "loyalty", keywords: "redeem value maximum" },
  { label: "Membership level rules", section: "loyalty", keywords: "tier downgrade grace period gold" },
  { label: "Combining coupons, happy hours and rewards", section: "loyalty", keywords: "stacking discount" },
  { label: "Birthday and anniversary gifts", section: "loyalty", keywords: "yearly reward" },
  { label: "Inviting friends", section: "loyalty", keywords: "referral code bonus" },
  { label: "Weekly limit for promotions", section: "loyalty", keywords: "marketing messages frequency" },
  { label: "Currency and timezone", section: "payments", keywords: "locale pkr usd" },
  { label: "Tax and service charge", section: "payments", keywords: "gst vat rate percent" },
  { label: "Payment methods", section: "payments", keywords: "cash card wallet accepted" },
  { label: "Bank details, EasyPaisa and JazzCash", section: "payments", keywords: "iban account title wallet" },
  { label: "Receipt and tax registration", section: "payments", keywords: "ntn footer thermal bill printer" },
  { label: "POS order type, discounts and barcodes", section: "pos", keywords: "point of sale limit drawer paper" },
  { label: "Stock deduction and expiry warnings", section: "inventory", keywords: "negative approval availability" },
  { label: "Accounting activation, limits and locked periods", section: "finance", keywords: "books expense approval" },
  { label: "Devices allowed for PIN sign-in", section: "workforce", keywords: "staff employee authorize" },
  { label: "AI assistant and smart menu", section: "marketing", keywords: "chat guest" },
  { label: "Gemini connection and limits", section: "marketing", view: "gemini", keywords: "ai key images daily spend" },
  { label: "AI usage and cost", section: "marketing", view: "usage", keywords: "tokens gemini" },
  { label: "WhatsApp and sound alerts", section: "notifications", keywords: "notification phone new order chime" },
  { label: "Email and WhatsApp connection status", section: "notifications", keywords: "gmail smtp integration cloud api" },
  { label: "Webhooks, printer and audit log", section: "notifications", keywords: "hardware cash drawer extensions" },
  { label: "Password and two-factor sign-in", section: "security", keywords: "totp recovery codes" },
  { label: "Signed-in devices and idle lock", section: "security", keywords: "sessions history logout" },
  { label: "Export and restore a backup", section: "backup", keywords: "import download data" },
  { label: "Demo workspace and sample data", section: "demo", keywords: "testing simulation scenario" },
];
