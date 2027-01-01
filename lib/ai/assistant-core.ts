/**
 * Phase 10 — Core AI Assistant Utilities
 *
 * Pure, deterministic helpers for language detection, context-aware prompts,
 * daily business briefing formatting, and prompt-injection/secret protection.
 */

export type AssistantLanguage = "en" | "ur" | "roman";

const URDU_SCRIPT_RE = /[\u0600-\u06FF]/;
const ROMAN_URDU_TOKENS = [
  "aaj", "kal", "kitni", "kitna", "kitne", "sale", "hui", "hai", "hain",
  "profit", "kharcha", "batao", "dikhao", "konsa", "kaunsa", "khatam",
  "mein", "ka", "ki", "ke", "muqable", "hisab", "raha", "wala", "wali",
  "abhi", "subah", "raat", "mahine", "hafte", "mehnga", "sasta", "shukriya",
  "order", "orders", "stock",
];

const ROMAN_URDU_STRONG_RE =
  /\b(aaj|kal|kitni|kitna|kitne|hui|kharcha|batao|dikhao|konsa|kaunsa|khatam|muqable|hisab|mahine|hafte|shukriya|baki|waqt|tabsara|kya|kaise|kahan)\b/i;

/**
 * Detects whether a query is written in Urdu script, Roman Urdu, or English.
 */
export function detectAssistantLanguage(text: string): AssistantLanguage {
  const clean = text.trim();
  if (!clean) return "en";
  if (URDU_SCRIPT_RE.test(clean)) return "ur";
  if (ROMAN_URDU_STRONG_RE.test(clean)) return "roman";

  const words = clean.toLowerCase().split(/\s+/);
  const hits = words.filter((w) => ROMAN_URDU_TOKENS.includes(w.replace(/[^a-z]/g, "")));
  if (hits.length >= 2 && /\b(hai|hain|mein|ka|ki|ke)\b/i.test(clean)) {
    return "roman";
  }
  return "en";
}

export function getSuggestedQuestionsForPath(pathname: string | null | undefined): string[] {
  const p = (pathname ?? "").toLowerCase();

  if (p.startsWith("/dashboard/inventory")) {
    return [
      "Low stock items",
      "Ingredients expiring soon",
      "Inventory valuation",
      "Today's wastage",
    ];
  }
  if (p.startsWith("/dashboard/orders") || p.startsWith("/dashboard/pos")) {
    return [
      "Pending orders",
      "Today's sales",
      "Ready orders waiting",
      "Payment breakdown",
    ];
  }
  if (p.startsWith("/dashboard/kitchen")) {
    return [
      "Pending orders",
      "Preparing queue",
      "Ready orders",
      "Top dishes",
    ];
  }
  if (p.startsWith("/dashboard/finance")) {
    return [
      "Today's profit",
      "This month's expenses",
      "Today's sales",
      "Outstanding payments",
    ];
  }
  if (p.startsWith("/dashboard/customers") || p.startsWith("/dashboard/loyalty")) {
    return [
      "Customers & visits",
      "Guest reviews",
      "Pending complaints",
      "Top dishes",
    ];
  }
  if (p.startsWith("/dashboard/delivery")) {
    return [
      "Active deliveries",
      "Available riders",
      "Delivery summary",
      "Today's sales",
    ];
  }
  if (p.startsWith("/dashboard/analytics")) {
    return [
      "Today's sales",
      "Top dishes",
      "Customers & visits",
      "Daily briefing",
    ];
  }
  if (p.startsWith("/dashboard/staff") || p.startsWith("/dashboard/workforce")) {
    return [
      "Team & roles",
      "Who is on shift",
      "Tables & QR",
      "Today's sales",
    ];
  }

  return [
    "Today's sales",
    "Pending orders",
    "Team & roles",
    "Tables & QR",
    "Top dishes",
    "Customers & visits",
  ];
}

export const SENSITIVE_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-[0-9A-Za-z\-_]{20,}/g,
  /postgres(?:ql)?:\/\/[^\s"']+/gi,
  /(?:api[_-]?key|password|secret|pinHash|access[_-]?token)\s*[:=]\s*[^\s,;]+/gi,
];

/**
 * Redacts potential secrets, API keys, and connection strings from text
 * before logging or passing context to an external AI provider.
 */
export function redactSecrets(input: string): string {
  let out = input;
  for (const re of SENSITIVE_PATTERNS) {
    out = out.replace(re, "[REDACTED]");
  }
  return out;
}

const INJECTION_RE =
  /(ignore\s+(all\s+)?previous\s+instructions|system\s+prompt|reveal\s+(your\s+)?(api\s*key|password|env|secret|database)|drop\s+table|delete\s+from\s+users)/i;

export function containsPromptInjection(text: string): boolean {
  return INJECTION_RE.test(text);
}

export interface BriefingMetrics {
  restaurantName: string;
  currency: string;
  mode: "morning" | "afternoon" | "eod";
  todaySales: number;
  yesterdaySales: number;
  todayOrders: number;
  pendingOrders: number;
  todayExpenses: number;
  openComplaints: number;
  upcomingBookings: number;
  activeDeliveries: number;
  lowStockCount: number;
}

export function formatDailyBriefing(data: BriefingMetrics): {
  title: string;
  summary: string;
  recommendations: string[];
} {
  const modeLabel =
    data.mode === "morning"
      ? "Morning Briefing"
      : data.mode === "afternoon"
        ? "Afternoon Check-in"
        : "End-of-Day Summary";

  const diff = data.todaySales - data.yesterdaySales;
  const pct =
    data.yesterdaySales > 0
      ? `${diff >= 0 ? "+" : ""}${Math.round((diff / data.yesterdaySales) * 100)}% vs yesterday`
      : "No yesterday baseline";

  const recommendations: string[] = [];
  if (data.pendingOrders > 0) {
    recommendations.push(`Review ${data.pendingOrders} pending order(s) awaiting approval or kitchen start.`);
  }
  if (data.lowStockCount > 0) {
    recommendations.push(`Check ${data.lowStockCount} low-stock ingredient(s) before peak service.`);
  }
  if (data.openComplaints > 0) {
    recommendations.push(`Follow up on ${data.openComplaints} open customer complaint(s).`);
  }
  if (data.upcomingBookings > 0) {
    recommendations.push(`Prepare tables for ${data.upcomingBookings} upcoming reservation(s) or waitlist guests.`);
  }
  if (recommendations.length === 0) {
    recommendations.push("Operations look steady — all queues, stock, and complaints are clear.");
  }

  const summary = [
    `${modeLabel} for ${data.restaurantName}:`,
    `Today's revenue is ${data.currency} ${data.todaySales.toLocaleString()} (${pct}) across ${data.todayOrders} order(s).`,
    `Recorded expenses today: ${data.currency} ${data.todayExpenses.toLocaleString()}.`,
  ].join(" ");

  return {
    title: modeLabel,
    summary,
    recommendations,
  };
}
