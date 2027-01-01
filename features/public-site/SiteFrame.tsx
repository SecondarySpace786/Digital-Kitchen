import Link from "next/link";
import { Utensils } from "lucide-react";
import { PLATFORM_FEATURES } from "@/lib/seo/features";

const LINK = "text-xs font-semibold text-zinc-600 hover:text-zinc-900";

export function SiteHeader({ width = "max-w-6xl" }: { width?: string }) {
  return (
    <header className="border-b border-zinc-200 bg-white">
      <div className={`mx-auto flex h-16 items-center justify-between gap-3 px-4 sm:px-6 ${width}`}>
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400"><Utensils aria-hidden className="h-4.5 w-4.5" /></span>
          <span className="text-sm font-bold tracking-tight">TableOS</span>
        </Link>
        <nav aria-label="Main" className="flex shrink-0 items-center gap-3 sm:gap-4">
          <Link href="/features" className={LINK}>Features</Link>
          <Link href="/login" className={`hidden sm:inline ${LINK}`}>Sign in</Link>
          <Link href="/register" className="inline-flex h-9 items-center rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800">Get started</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-white">
      <nav aria-label="Features" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h2 className="text-xs font-bold text-zinc-900">What TableOS does</h2>
        <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
          {PLATFORM_FEATURES.map((feature) => <li key={feature.slug}><Link href={`/features/${feature.slug}`} className={`${LINK} inline-block py-1`}>{feature.name}</Link></li>)}
          <li><Link href="/features" className={`${LINK} inline-block py-1 text-amber-700`}>All features</Link></li>
        </ul>
      </nav>
    </footer>
  );
}
