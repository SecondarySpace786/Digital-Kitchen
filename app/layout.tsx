import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist_Mono, Poppins } from "next/font/google";
import { AppProviders } from "@/components/providers/AppProviders";
import { VisitorInsights } from "@/components/insights/VisitorInsights";
import "./globals.css";
import "./motion.css";
import { BOOT_SCRIPT } from "@/lib/motion/boot-script";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-mono-code",
  subsets: ["latin"],
});

import { getSiteUrl } from "@/lib/seo/engine";

const SITE_URL = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "TableOS — Smart Restaurant Operating System",
    template: "%s | TableOS",
  },
  description:
    "Multi-tenant Smart Restaurant Management & Digital Dining Platform with QR ordering, POS billing, KDS, inventory, accounting, delivery tracking, and analytics.",
  openGraph: {
    type: "website",
    siteName: "TableOS",
    title: "TableOS — Smart Restaurant Operating System",
    description:
      "All-in-one restaurant management software with QR ordering, POS, kitchen display, inventory, accounting, delivery, loyalty, and business intelligence.",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "TableOS — Smart Restaurant Operating System",
    description:
      "All-in-one restaurant management software with QR ordering, POS, kitchen display, inventory, accounting, delivery, loyalty, and business intelligence.",
  },
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION }
    : undefined,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${poppins.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-[#f8f7f4] font-sans text-zinc-900">
        <AppProviders>{children}</AppProviders>
        {process.env.NODE_ENV === "production" && (
          <Suspense fallback={null}>
            <VisitorInsights />
          </Suspense>
        )}
      </body>
    </html>
  );
}
