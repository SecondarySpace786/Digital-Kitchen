import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { SiteFooter, SiteHeader } from "@/features/public-site/SiteFrame";
import { PLATFORM_FEATURES } from "@/lib/seo/features";
import { breadcrumbs } from "@/lib/seo/json-ld";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Restaurant Management Software Features | TableOS",
  description: "POS, QR ordering, kitchen display, inventory, accounting, delivery, loyalty, staff and analytics in one restaurant management system. See what each part does.",
  path: "/features",
});

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <JsonLd data={breadcrumbs([{ name: "Home", path: "/" }, { name: "Features", path: "/features" }])} />
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800"><Sparkles aria-hidden className="h-3.5 w-3.5" />Restaurant management software</p>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Everything a restaurant runs on, in one system</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600">
            An order taken at a table, at the counter or online reaches the same kitchen, reduces the same stock and ends up in the same accounts. Open a part to see how it works during a shift.
          </p>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_FEATURES.map((feature) => (
            <li key={feature.slug}>
              <Link href={`/features/${feature.slug}`} className="group flex h-full flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs transition-colors hover:border-amber-400">
                <div>
                  <h2 className="text-base font-bold text-zinc-900 group-hover:text-amber-700">{feature.name}</h2>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">{feature.description}</p>
                </div>
                <span aria-hidden className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-amber-700">How it works <ArrowRight className="h-3.5 w-3.5" /></span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </div>
  );
}
