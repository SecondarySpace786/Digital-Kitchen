export interface PlatformPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  ratioLabel: string;
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  { id: "ig_square", label: "Instagram Square", width: 1080, height: 1080, ratioLabel: "1:1" },
  { id: "ig_story", label: "Instagram / WA Story", width: 1080, height: 1920, ratioLabel: "9:16" },
  { id: "fb_post", label: "Facebook Post", width: 1200, height: 630, ratioLabel: "1.9:1" },
  { id: "wa_status", label: "WhatsApp Status", width: 1080, height: 1920, ratioLabel: "9:16" },
  { id: "flyer_a4", label: "Flyer / Poster (A4)", width: 1240, height: 1754, ratioLabel: "A4" },
];

export interface DesignStyle {
  id: string;
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  textColor: string;
  mutedColor: string;
  badgeBg: string;
  badgeText: string;
  promptHint: string;
}

export const DESIGN_STYLES: DesignStyle[] = [
  {
    id: "orange_black",
    label: "Orange & Black",
    bgFrom: "#18181b",
    bgTo: "#27272a",
    accent: "#d97706",
    textColor: "#ffffff",
    mutedColor: "#d4d4d8",
    badgeBg: "#ea580c",
    badgeText: "#ffffff",
    promptHint: "Bold dark charcoal background with vibrant warm amber and orange rim lighting, dramatic restaurant food photography.",
  },
  {
    id: "dark_cinematic",
    label: "Dark Cinematic",
    bgFrom: "#09090b",
    bgTo: "#1c1917",
    accent: "#f59e0b",
    textColor: "#fafaf9",
    mutedColor: "#a8a29e",
    badgeBg: "#f59e0b",
    badgeText: "#18181b",
    promptHint: "Moody fine-dining studio photography, subtle steam, warm spotlight, rich dark wood surface.",
  },
  {
    id: "premium_warm",
    label: "Premium Food Ad",
    bgFrom: "#fffbeb",
    bgTo: "#fed7aa",
    accent: "#b45309",
    textColor: "#18181b",
    mutedColor: "#57534e",
    badgeBg: "#c2410c",
    badgeText: "#ffffff",
    promptHint: "Warm sunlit editorial food magazine style, clean cream backdrop, appetizing gourmet plating.",
  },
  {
    id: "modern_minimal",
    label: "Modern Minimal",
    bgFrom: "#fafaf9",
    bgTo: "#f5f5f4",
    accent: "#18181b",
    textColor: "#09090b",
    mutedColor: "#71717a",
    badgeBg: "#18181b",
    badgeText: "#fbbf24",
    promptHint: "Minimalist Scandinavian studio food shot on matte off-white stone surface with soft natural shadows.",
  },
  {
    id: "pakistani_trad",
    label: "Pakistani Traditional",
    bgFrom: "#451a03",
    bgTo: "#78350f",
    accent: "#fbbf24",
    textColor: "#fffbeb",
    mutedColor: "#fde68a",
    badgeBg: "#f59e0b",
    badgeText: "#451a03",
    promptHint: "Rich traditional copper karahi serving, warm spices scattered artfully, subtle brass accents.",
  },
  {
    id: "bbq_charcoal",
    label: "Premium BBQ",
    bgFrom: "#1c0a00",
    bgTo: "#431407",
    accent: "#f97316",
    textColor: "#ffffff",
    mutedColor: "#fdba74",
    badgeBg: "#dc2626",
    badgeText: "#ffffff",
    promptHint: "Sizzling charcoal grill glow, rising aromatic smoke, intense orange ember lighting.",
  },
  {
    id: "dessert_sweet",
    label: "Dessert & Ice Cream",
    bgFrom: "#fdf2f8",
    bgTo: "#fce7f3",
    accent: "#db2777",
    textColor: "#500724",
    mutedColor: "#9d174d",
    badgeBg: "#be185d",
    badgeText: "#ffffff",
    promptHint: "Pastel patisserie studio backdrop, crisp bright lighting, glossy decadent dessert presentation.",
  },
  {
    id: "fresh_green",
    label: "Fresh & Healthy",
    bgFrom: "#ecfdf5",
    bgTo: "#d1fae5",
    accent: "#059669",
    textColor: "#064e3b",
    mutedColor: "#047857",
    badgeBg: "#047857",
    badgeText: "#ffffff",
    promptHint: "Fresh herbs, bright daylight photography, vibrant crisp green aesthetic.",
  },
];

export interface MarketingTemplate {
  id: string;
  title: string;
  category: string;
  styleId: string;
  platformId: string;
  headline: string;
  subheadline: string;
  cta: string;
  discountBadge: string;
}

export const MARKETING_TEMPLATES: MarketingTemplate[] = [
  {
    id: "tpl_signature",
    title: "Chef's Signature Dish",
    category: "Single Dish",
    styleId: "orange_black",
    platformId: "ig_square",
    headline: "Taste Perfection Tonight",
    subheadline: "Freshly prepared with authentic spices & premium ingredients.",
    cta: "Order Now",
    discountBadge: "BESTSELLER",
  },
  {
    id: "tpl_weekend_bbq",
    title: "Weekend BBQ Night",
    category: "BBQ",
    styleId: "bbq_charcoal",
    platformId: "ig_story",
    headline: "Sizzling Weekend BBQ",
    subheadline: "Charcoal-grilled live from our open pit. Dine-in & Delivery.",
    cta: "Book Your Table",
    discountBadge: "HOT & FRESH",
  },
  {
    id: "tpl_combo_blast",
    title: "Combo Deal Blast",
    category: "Combo",
    styleId: "dark_cinematic",
    platformId: "ig_square",
    headline: "Mega Feast Combo",
    subheadline: "More flavor, better savings — perfect for friends & family.",
    cta: "Grab The Deal",
    discountBadge: "SAVE 15%",
  },
  {
    id: "tpl_lunch_special",
    title: "Express Lunch Special",
    category: "Lunch",
    styleId: "premium_warm",
    platformId: "fb_post",
    headline: "Lunch Done Right",
    subheadline: "Hot, delicious, and served fast between 12 PM – 4 PM.",
    cta: "Order Online",
    discountBadge: "LUNCH DEAL",
  },
  {
    id: "tpl_desi_royal",
    title: "Royal Pakistani Karahi",
    category: "Traditional",
    styleId: "pakistani_trad",
    platformId: "flyer_a4",
    headline: "Authentic Desi Flavor",
    subheadline: "Traditional family recipes crafted fresh in every wok.",
    cta: "Scan QR to Order",
    discountBadge: "CHEF SPECIAL",
  },
  {
    id: "tpl_sweet_treat",
    title: "Sweet Dessert Craving",
    category: "Dessert",
    styleId: "dessert_sweet",
    platformId: "ig_square",
    headline: "Sweeten Your Day",
    subheadline: "Decadent handcrafted desserts & artisan scoops.",
    cta: "Treat Yourself",
    discountBadge: "NEW",
  },
];

export interface SavedMarketingDesign {
  id: string;
  name: string;
  productName: string;
  productImage: string | null;
  priceText: string;
  styleId: string;
  platformId: string;
  headline: string;
  subheadline: string;
  cta: string;
  discountBadge: string;
  caption: string;
  aiImageUrl: string | null;
  showLogo: boolean;
  showPrice: boolean;
  showQr: boolean;
  showContact: boolean;
  updatedAt: string;
}
