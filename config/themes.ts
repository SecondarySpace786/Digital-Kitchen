export type ColorThemeId =
  | "default"
  | "ivory-espresso"
  | "alabaster-slate"
  | "linen-terracotta"
  | "sage-olive"
  | "pearl-indigo";

export interface ThemeDefinition {
  id: ColorThemeId;
  name: string;
  description: string;
  swatches: {
    background: string;
    surface: string;
    primary: string;
    accent: string;
    secondary: string;
    text: string;
    border: string;
  };
}

export const COLOR_THEMES: ThemeDefinition[] = [
  {
    id: "default",
    name: "Current Default",
    description: "Warm stone canvas, crisp white cards & amber gold accents.",
    swatches: {
      background: "#f8f7f4",
      surface: "#ffffff",
      primary: "#18181b",
      accent: "#d97706",
      secondary: "#fef3c7",
      text: "#18181b",
      border: "#e4e4e7",
    },
  },
  {
    id: "ivory-espresso",
    name: "Warm Ivory & Espresso",
    description: "Soft warm ivory, deep espresso brown & champagne amber.",
    swatches: {
      background: "#faf6f0",
      surface: "#ffffff",
      primary: "#3e2723",
      accent: "#b45309",
      secondary: "#f3e8d8",
      text: "#2c1d18",
      border: "#e7dccb",
    },
  },
  {
    id: "alabaster-slate",
    name: "Alabaster & Midnight Slate",
    description: "Cool light gray, midnight slate & emerald mint accents.",
    swatches: {
      background: "#f4f6f8",
      surface: "#ffffff",
      primary: "#1e293b",
      accent: "#059669",
      secondary: "#d1fae5",
      text: "#0f172a",
      border: "#dce3ea",
    },
  },
  {
    id: "linen-terracotta",
    name: "Warm Linen & Terracotta",
    description: "Soft linen, warm cream cards & muted terracotta peach.",
    swatches: {
      background: "#f7f2ec",
      surface: "#fffdf9",
      primary: "#292524",
      accent: "#c2410c",
      secondary: "#ffedd5",
      text: "#292524",
      border: "#e6dcd0",
    },
  },
  {
    id: "sage-olive",
    name: "Sage Mist & Forest Olive",
    description: "Muted sage off-white, deep forest green & warm brass.",
    swatches: {
      background: "#f2f5f2",
      surface: "#ffffff",
      primary: "#1b4332",
      accent: "#847528",
      secondary: "#e2ece3",
      text: "#162a20",
      border: "#d5e0d6",
    },
  },
  {
    id: "pearl-indigo",
    name: "Soft Pearl & Royal Indigo",
    description: "Clean soft pearl, deep royal indigo & soft teal accents.",
    swatches: {
      background: "#f5f6fa",
      surface: "#ffffff",
      primary: "#1e1b4b",
      accent: "#4f46e5",
      secondary: "#e0e7ff",
      text: "#1e1b4b",
      border: "#dfe3ef",
    },
  },
];

export const DEFAULT_COLOR_THEME: ColorThemeId = "default";

export function isValidColorTheme(val: string | null): val is ColorThemeId {
  return COLOR_THEMES.some((t) => t.id === val);
}
