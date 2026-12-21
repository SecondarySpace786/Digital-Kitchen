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

/** Swatches mirror the seed values in app/globals.css; keep both in sync. */
export const COLOR_THEMES: ThemeDefinition[] = [
  {
    id: "default",
    name: "Saffron & Ink",
    description: "Porcelain canvas, service-navy ink and a saffron accent. The TableOS signature.",
    swatches: {
      background: "#f3f4f7",
      surface: "#ffffff",
      primary: "#171c2a",
      accent: "#f09612",
      secondary: "#fff8eb",
      text: "#171c2a",
      border: "#e1e4ea",
    },
  },
  {
    id: "ivory-espresso",
    name: "Ivory & Espresso",
    description: "Warm ivory, espresso brown and toasted caramel.",
    swatches: {
      background: "#f7f3ee",
      surface: "#ffffff",
      primary: "#2a1e19",
      accent: "#c27a2c",
      secondary: "#f8efe5",
      text: "#2a1e19",
      border: "#e6e0dc",
    },
  },
  {
    id: "alabaster-slate",
    name: "Alabaster & Mint",
    description: "Cool alabaster, midnight slate and fresh mint green.",
    swatches: {
      background: "#f1f4f7",
      surface: "#ffffff",
      primary: "#152033",
      accent: "#10a674",
      secondary: "#e8f7f1",
      text: "#152033",
      border: "#dde0e5",
    },
  },
  {
    id: "linen-terracotta",
    name: "Linen & Paprika",
    description: "Soft linen, charcoal and smoked paprika.",
    swatches: {
      background: "#f6f1eb",
      surface: "#ffffff",
      primary: "#2a2421",
      accent: "#d4643a",
      secondary: "#fcefe9",
      text: "#2a2421",
      border: "#e2dfdd",
    },
  },
  {
    id: "sage-olive",
    name: "Sage & Brass",
    description: "Sage mist, forest green and brushed brass.",
    swatches: {
      background: "#f0f4ef",
      surface: "#ffffff",
      primary: "#173026",
      accent: "#a08b2f",
      secondary: "#f6f3e6",
      text: "#173026",
      border: "#dce1de",
    },
  },
  {
    id: "pearl-indigo",
    name: "Pearl & Indigo",
    description: "Clean pearl, royal indigo and violet highlights.",
    swatches: {
      background: "#f4f5fa",
      surface: "#ffffff",
      primary: "#1b1a44",
      accent: "#6366f1",
      secondary: "#efefff",
      text: "#1b1a44",
      border: "#dedee6",
    },
  },
];

export const DEFAULT_COLOR_THEME: ColorThemeId = "default";

export function isValidColorTheme(val: string | null): val is ColorThemeId {
  return COLOR_THEMES.some((t) => t.id === val);
}
