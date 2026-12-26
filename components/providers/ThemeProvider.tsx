"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import {
  DEFAULT_COLOR_THEME,
  isValidColorTheme,
  type ColorThemeId,
} from "@/config/themes";
import { motionOn } from "@/components/motion/motionStore";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const THEME_STORAGE_KEY = "tableos_theme";
const COLOR_THEME_STORAGE_KEY = "tableos_color_theme";
const THEME_EVENT = "tableos-theme-change";

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  colorTheme: ColorThemeId;
  setTheme: (next: ThemePreference) => void;
  setColorTheme: (next: ColorThemeId) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  resolvedTheme: "light",
  colorTheme: DEFAULT_COLOR_THEME,
  setTheme: () => {},
  setColorTheme: () => {},
  toggleTheme: () => {},
});

function readStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "light" || stored === "dark" || stored === "system") {
    return stored;
  }
  return "light";
}

function readStoredColorTheme(): ColorThemeId {
  if (typeof window === "undefined") return DEFAULT_COLOR_THEME;
  const stored = window.localStorage.getItem(COLOR_THEME_STORAGE_KEY);
  return isValidColorTheme(stored) ? stored : DEFAULT_COLOR_THEME;
}

function subscribeThemeStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY || e.key === COLOR_THEME_STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

function readSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function subscribeSystemTheme(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function applyThemeToDom(resolved: ResolvedTheme, colorTheme: ColorThemeId) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const dark = resolved === "dark";
  const changes = root.classList.contains("dark") !== dark || root.getAttribute("data-theme") !== colorTheme;
  const apply = () => {
    root.classList.toggle("dark", dark);
    root.style.colorScheme = resolved;
    root.setAttribute("data-theme", colorTheme);
  };
  // A cross-fade between the two palettes; the new one applies at once without support.
  if (changes && motionOn() && !document.hidden && document.startViewTransition) {
    // A newer transition skips this one, which rejects `ready`; the theme still applies.
    document.startViewTransition(apply).ready.catch(() => {});
  } else {
    apply();
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore<ThemePreference>(
    subscribeThemeStore,
    readStoredTheme,
    () => "light"
  );

  const colorTheme = useSyncExternalStore<ColorThemeId>(
    subscribeThemeStore,
    readStoredColorTheme,
    () => DEFAULT_COLOR_THEME
  );

  const systemTheme = useSyncExternalStore<ResolvedTheme>(
    subscribeSystemTheme,
    readSystemTheme,
    () => "light"
  );

  const resolvedTheme: ResolvedTheme =
    theme === "system" ? systemTheme : theme;

  // Reads storage directly: during hydration the state still holds server defaults.
  useEffect(() => {
    const stored = readStoredTheme();
    applyThemeToDom(stored === "system" ? readSystemTheme() : stored, readStoredColorTheme());
  }, [resolvedTheme, colorTheme]);

  const setTheme = useCallback(
    (next: ThemePreference) => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
        const nextResolved: ResolvedTheme =
          next === "system" ? readSystemTheme() : next;
        applyThemeToDom(nextResolved, readStoredColorTheme());
        window.dispatchEvent(new Event(THEME_EVENT));
      } catch {
        // Ignore storage errors in private browsing
      }
    },
    []
  );

  const setColorTheme = useCallback((next: ColorThemeId) => {
    try {
      window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, next);
      const currentMode = readStoredTheme();
      const nextResolved: ResolvedTheme =
        currentMode === "system" ? readSystemTheme() : currentMode;
      applyThemeToDom(nextResolved, next);
      window.dispatchEvent(new Event(THEME_EVENT));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
  }, [resolvedTheme, setTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        colorTheme,
        setTheme,
        setColorTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
