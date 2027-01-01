import type { Metadata, Viewport } from "next";

/** Only staff pages offer the app to install. Guests see an ordinary website. */
export const appMetadata: Metadata = {
  manifest: "/app.webmanifest",
  icons: { apple: { url: "/icons/app-180.png", sizes: "180x180" } },
  appleWebApp: { capable: true, title: "TableOS", statusBarStyle: "default" },
};

export const appViewport: Viewport = { themeColor: "#18181b" };
