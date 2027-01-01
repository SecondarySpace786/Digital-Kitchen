import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist_Mono, Poppins } from "next/font/google";
import { AppProviders } from "@/components/providers/AppProviders";
import { VisitorInsights } from "@/components/insights/VisitorInsights";
import { getSiteUrl } from "@/lib/seo/site";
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

const DESCRIPTION = "Restaurant management software for QR ordering, POS, kitchen display, inventory, accounting, delivery, loyalty and reports, in one system.";

/** Only defaults: each public page sets its own, and private pages are marked "noindex" in next.config.ts. */
export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: { default: "TableOS, Restaurant Management Software", template: "%s | TableOS" },
  description: DESCRIPTION,
  applicationName: "TableOS",
  verification: process.env.GOOGLE_SITE_VERIFICATION?.trim() ? { google: process.env.GOOGLE_SITE_VERIFICATION.trim() } : undefined,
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
