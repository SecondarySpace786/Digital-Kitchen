import type { Metadata } from "next";

export const DEFAULT_SITE_URL = "https://tableos.app";

/**
 * Returns the canonical production site URL.
 * Prefers NEXT_PUBLIC_SITE_URL or SITE_URL; strips trailing slashes.
 */
export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    "";
  if (raw) {
    return raw.replace(/\/+$/, "");
  }
  return DEFAULT_SITE_URL;
}

export function buildCanonicalUrl(path: string): string {
  const base = getSiteUrl();
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${base}${clean === "/" ? "" : clean.replace(/\/+$/, "")}`;
}

export const PRIVATE_DISALLOW_PATHS = [
  "/dashboard",
  "/dashboard/",
  "/admin",
  "/admin/",
  "/api/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/account/",
  "/activate/",
  "/r/",
  "/delivery/track/",
  "/rider/",
  "/staff/",
  "/pos/",
] as const;

export interface RestaurantSeoSettings {
  publicProfileEnabled: boolean;
  allowIndexing: boolean;
  autoGenerate: boolean;
  customTitle: string;
  customDescription: string;
  cuisines: string[];
  city: string;
  area: string;
  googleMapsUrl: string;
  socialImageUrl: string;
  instagramUrl: string;
  facebookUrl: string;
}

export const DEFAULT_RESTAURANT_SEO_SETTINGS: RestaurantSeoSettings = {
  publicProfileEnabled: true,
  allowIndexing: true,
  autoGenerate: true,
  customTitle: "",
  customDescription: "",
  cuisines: [],
  city: "",
  area: "",
  googleMapsUrl: "",
  socialImageUrl: "",
  instagramUrl: "",
  facebookUrl: "",
};

export function parseRestaurantSeoSettings(alertThresholds: unknown): RestaurantSeoSettings {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.seo && typeof root.seo === "object" && !Array.isArray(root.seo)
      ? (root.seo as Partial<RestaurantSeoSettings>)
      : {};

  return {
    ...DEFAULT_RESTAURANT_SEO_SETTINGS,
    ...raw,
    cuisines: Array.isArray(raw.cuisines)
      ? raw.cuisines.map((c) => String(c).trim()).filter(Boolean).slice(0, 8)
      : [],
    customTitle: typeof raw.customTitle === "string" ? raw.customTitle.trim().slice(0, 70) : "",
    customDescription:
      typeof raw.customDescription === "string" ? raw.customDescription.trim().slice(0, 170) : "",
    city: typeof raw.city === "string" ? raw.city.trim().slice(0, 60) : "",
    area: typeof raw.area === "string" ? raw.area.trim().slice(0, 80) : "",
    googleMapsUrl: typeof raw.googleMapsUrl === "string" ? raw.googleMapsUrl.trim().slice(0, 300) : "",
    socialImageUrl: typeof raw.socialImageUrl === "string" ? raw.socialImageUrl.trim().slice(0, 300) : "",
    instagramUrl: typeof raw.instagramUrl === "string" ? raw.instagramUrl.trim().slice(0, 200) : "",
    facebookUrl: typeof raw.facebookUrl === "string" ? raw.facebookUrl.trim().slice(0, 200) : "",
  };
}

export interface RestaurantSeoSource {
  name: string;
  slug: string;
  description?: string | null;
  address?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  openingTime?: string | null;
  closingTime?: string | null;
  currency?: string;
  seo?: Partial<RestaurantSeoSettings>;
  pageLabel?: string;
  path?: string;
}

export function buildRestaurantSeoMetadata(source: RestaurantSeoSource): Metadata {
  const seo = { ...DEFAULT_RESTAURANT_SEO_SETTINGS, ...(source.seo ?? {}) };
  const location = [seo.area, seo.city].filter(Boolean).join(", ");
  const placeSuffix = location ? ` ${location}` : "";
  const pageSuffix = source.pageLabel ? ` | ${source.pageLabel}` : " | Menu, Prices and Online Ordering";

  const autoTitle = `${source.name}${placeSuffix}${pageSuffix}`;
  const title = !seo.autoGenerate && seo.customTitle ? seo.customTitle : autoTitle;

  const autoDescription = source.description?.trim()
    ? source.description.trim().slice(0, 160)
    : `Explore ${source.name}${location ? ` in ${location}` : ""}, discover the latest menu, check prices, book a table, and order online.`;
  const description =
    !seo.autoGenerate && seo.customDescription ? seo.customDescription : autoDescription;

  const canonical = buildCanonicalUrl(source.path ?? `/delivery/${source.slug}`);
  const ogImage = seo.socialImageUrl || source.coverImageUrl || source.logoUrl || undefined;
  const indexable = seo.publicProfileEnabled && seo.allowIndexing;

  return {
    title,
    description,
    alternates: { canonical },
    robots: indexable
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: source.name,
      type: "website",
      images: ogImage ? [{ url: ogImage, alt: `${source.name} preview` }] : undefined,
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

export function evaluateRestaurantSeoHealth(source: {
  name: string;
  description?: string | null;
  address?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  openingTime?: string | null;
  closingTime?: string | null;
  seo: RestaurantSeoSettings;
}): {
  checklistScore: number;
  checks: Array<{ id: string; label: string; passed: boolean; tip: string }>;
} {
  const checks = [
    {
      id: "public",
      label: "Public profile enabled",
      passed: source.seo.publicProfileEnabled && source.seo.allowIndexing,
      tip: "Enable both Public Profile and Search Indexing to appear in sitemap.xml.",
    },
    {
      id: "desc",
      label: "Description added (30+ chars)",
      passed: Boolean((source.seo.customDescription || source.description || "").trim().length >= 30),
      tip: "Write a clear summary mentioning signature dishes and location.",
    },
    {
      id: "location",
      label: "City & address provided",
      passed: Boolean(source.seo.city.trim() && (source.address || "").trim()),
      tip: "Add your city and street address for local search visibility.",
    },
    {
      id: "phone",
      label: "Public phone number set",
      passed: Boolean((source.phone || "").trim()),
      tip: "Add a contact phone number for restaurant structured data.",
    },
    {
      id: "hours",
      label: "Opening & closing hours set",
      passed: Boolean(source.openingTime && source.closingTime),
      tip: "Configure operating hours so search previews stay accurate.",
    },
    {
      id: "image",
      label: "Logo or social preview image set",
      passed: Boolean(source.seo.socialImageUrl || source.coverImageUrl || source.logoUrl),
      tip: "Upload a cover banner or logo for WhatsApp, Facebook, and LinkedIn previews.",
    },
    {
      id: "cuisines",
      label: "Cuisine categories listed",
      passed: source.seo.cuisines.length > 0,
      tip: "Add 1–3 cuisine tags (e.g. Pakistani, BBQ, Fast Food).",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const checklistScore = Math.round((passedCount / checks.length) * 100);
  return { checklistScore, checks };
}

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "TableOS",
    url: getSiteUrl(),
    description:
      "Multi-tenant Smart Restaurant Management & Digital Dining Platform with QR ordering, POS, KDS, inventory, accounting, delivery, and analytics.",
  };
}

export function buildSoftwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "TableOS — Smart Restaurant Operating System",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: getSiteUrl(),
    description:
      "All-in-one restaurant management software covering POS billing, QR table ordering, kitchen display, inventory, accounting, delivery tracking, loyalty, and business intelligence.",
  };
}

export function buildRestaurantJsonLd(source: RestaurantSeoSource) {
  const seo = { ...DEFAULT_RESTAURANT_SEO_SETTINGS, ...(source.seo ?? {}) };
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: source.name,
    url: buildCanonicalUrl(source.path ?? `/delivery/${source.slug}`),
  };
  if (source.description) data.description = source.description;
  if (source.phone) data.telephone = source.phone;
  if (source.coverImageUrl || source.logoUrl) {
    data.image = source.coverImageUrl || source.logoUrl;
  }
  if (seo.cuisines.length > 0) data.servesCuisine = seo.cuisines;
  if (source.address || seo.city) {
    data.address = {
      "@type": "PostalAddress",
      streetAddress: source.address || undefined,
      addressLocality: seo.city || undefined,
    };
  }
  if (source.openingTime && source.closingTime) {
    data.openingHours = `${source.openingTime}-${source.closingTime}`;
  }
  return data;
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildFaqJsonLd(faqs: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export interface PlatformFeaturePage {
  slug: string;
  title: string;
  shortTitle: string;
  summary: string;
  benefits: string[];
  faqs: Array<{ question: string; answer: string }>;
}

export const PLATFORM_FEATURES: PlatformFeaturePage[] = [
  {
    slug: "restaurant-pos",
    title: "Restaurant POS & Counter Billing Software",
    shortTitle: "Restaurant POS",
    summary: "Fast dine-in, takeaway, and counter billing with held orders, split payments, thermal receipt printing, and cash session tracking.",
    benefits: [
      "Touch-friendly order entry with variants, modifiers, and combos",
      "Cash, card, Easypaisa, JazzCash, and bank transfer support",
      "Direct sync with kitchen display, inventory, and daily Z-reports",
    ],
    faqs: [
      {
        question: "Does TableOS POS work for both dine-in and takeaway?",
        answer: "Yes. Counter staff can take dine-in, takeaway, and delivery orders in one unified workspace.",
      },
    ],
  },
  {
    slug: "qr-ordering",
    title: "QR Code Restaurant Ordering System",
    shortTitle: "QR Ordering",
    summary: "Let guests scan a table QR code to browse the digital menu, customize dishes, split bills, call a waiter, and track order progress.",
    benefits: [
      "No app download or mandatory guest account required",
      "English, Urdu (RTL), and Roman Urdu customer interface",
      "Allergen warnings and deterministic meal recommendations",
    ],
    faqs: [
      {
        question: "Are private table QR links indexed by Google?",
        answer: "No. Private table-specific QR ordering URLs (/r/[slug]/t/[token]) are blocked from search indexing.",
      },
    ],
  },
  {
    slug: "kitchen-display",
    title: "Kitchen Display System (KDS)",
    shortTitle: "Kitchen Display",
    summary: "Route orders automatically to Grill, Bar, Cold Kitchen, or custom stations with live timers and real-time ready alerts.",
    benefits: [
      "Station-based ticket routing with priority indicators",
      "Clear preparation notes and allergy alerts",
      "Instant status synchronization with floor staff and guests",
    ],
    faqs: [
      {
        question: "Can we configure multiple kitchen stations?",
        answer: "Yes. Each restaurant can define custom stations and assign menu items directly to them.",
      },
    ],
  },
  {
    slug: "inventory-management",
    title: "Restaurant Inventory & Supplier Management",
    shortTitle: "Inventory Management",
    summary: "Track ingredients, batches, expiry dates, recipes, suppliers, purchase orders, stocktaking, and food wastage in real time.",
    benefits: [
      "Recipe-level food costing and automatic stock deduction",
      "Low-stock and expiry alerts before service runs out",
      "Supplier invoices, purchase orders, and stock adjustment history",
    ],
    faqs: [
      {
        question: "Does inventory connect to our menu dishes?",
        answer: "Yes. Recipes map ingredients to menu items so sales deduct stock accurately without manual counting.",
      },
    ],
  },
  {
    slug: "restaurant-accounting",
    title: "Restaurant Accounting & Expense Tracking",
    shortTitle: "Restaurant Accounting",
    summary: "Manage expenses, cash drawers, bank accounts, payables, receivables, budgets, and Profit & Loss reporting.",
    benefits: [
      "Unified revenue, tax, discount, and expense tracking",
      "General ledger, trial balance, and cash flow reports",
      "Separate tracking for COD collections and rider payouts",
    ],
    faqs: [
      {
        question: "Are rider COD collections mixed with delivery earnings?",
        answer: "No. Cash collected on behalf of the restaurant is reconciled separately from rider earnings.",
      },
    ],
  },
  {
    slug: "table-management",
    title: "Restaurant Table Management & Live Floor Map",
    shortTitle: "Table Management",
    summary: "Design your dining hall zones visually, monitor live table occupancy, track reservations, and handle waiter calls instantly.",
    benefits: [
      "Interactive floor map with zones, capacities, and table statuses",
      "Unique printable QR codes for every dining table",
      "Integrated online reservations and waitlist queue",
    ],
    faqs: [
      {
        question: "Can we customize zones like Rooftop or VIP Hall?",
        answer: "Yes. You can organize tables across any number of custom restaurant zones.",
      },
    ],
  },
  {
    slug: "online-ordering",
    title: "Online Food Ordering & Public Digital Menu",
    shortTitle: "Online Ordering",
    summary: "Publish a mobile-first restaurant menu with dynamic SEO metadata, prices, delivery eligibility, and live order tracking.",
    benefits: [
      "Token-free public URLs built for search engine discoverability",
      "Automatic Open Graph and WhatsApp link previews",
      "Real-time availability synced from your menu manager",
    ],
    faqs: [
      {
        question: "Can owners control whether their restaurant appears in Google?",
        answer: "Yes. Visibility and indexing can be toggled anytime from Settings → SEO & Search Visibility.",
      },
    ],
  },
  {
    slug: "delivery-management",
    title: "Restaurant Delivery & Rider Management",
    shortTitle: "Delivery Management",
    summary: "Manage delivery zones, distance-based pricing, rider assignments, mobile rider portals, COD collection, and settlements.",
    benefits: [
      "Zone-based base fees plus per-km pricing with free-delivery perks",
      "Intelligent rider assignment with stale GPS fallback",
      "Private customer order tracking and rider-customer chat",
    ],
    faqs: [
      {
        question: "How are delivery fees calculated?",
        answer: "Fees are computed server-side from active restaurant delivery zones, included distance, and extra-km rates.",
      },
    ],
  },
  {
    slug: "customer-loyalty",
    title: "Restaurant Loyalty, Coupons & Campaigns",
    shortTitle: "Customer Loyalty",
    summary: "Grow repeat visits with configurable points, 5-tier memberships, digital membership cards, coupons, stamp cards, and referrals.",
    benefits: [
      "Opaque digital membership IDs and referral codes",
      "Server-validated coupons with minimum spend and discount caps",
      "Opt-in customer segmentation and draft marketing campaigns",
    ],
    faqs: [
      {
        question: "Do tips earn loyalty points?",
        answer: "No. Tips are excluded from points earning by default unless an owner explicitly configures otherwise.",
      },
    ],
  },
  {
    slug: "staff-management",
    title: "Restaurant Staff, HR & Payroll Management",
    shortTitle: "Staff Management",
    summary: "Manage role-based staff access, PIN logins, attendance shifts, overtime, payroll, leave, and employee documents.",
    benefits: [
      "Granular permissions for owners, managers, waiters, kitchen, cashiers, and riders",
      "Secure private storage for employee CVs and certificates",
      "Shift clock-in/out and deterministic payroll calculations",
    ],
    faqs: [
      {
        question: "Can staff log in without sharing the owner password?",
        answer: "Yes. Staff can sign in through the dedicated restaurant staff portal using their assigned credentials or PIN.",
      },
    ],
  },
  {
    slug: "business-intelligence",
    title: "Restaurant Business Intelligence & Analytics",
    shortTitle: "Business Intelligence",
    summary: "Track net sales, peak hours heatmaps, menu engineering quadrants, break-even targets, forecasting, and operational anomalies.",
    benefits: [
      "Statistical 7-day demand forecasting with zero paid AI fees",
      "Interactive What-If price simulator and break-even calculator",
      "Formula-safe CSV exports and permission-scoped reporting",
    ],
    faqs: [
      {
        question: "Does forecasting require a paid AI subscription?",
        answer: "No. TableOS uses transparent weekday-weighted moving averages computed directly from your historical orders.",
      },
    ],
  },
];
