"use client";

import "./globals.css";
import { RouteError } from "@/components/ui/RouteError";

/** The last resort, when the layout around every page fails. It replaces the whole document. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-full bg-[#f8f7f4] font-sans text-zinc-900">
        <title>TableOS</title>
        <RouteError {...props} />
      </body>
    </html>
  );
}
