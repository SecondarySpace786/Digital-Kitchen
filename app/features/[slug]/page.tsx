import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Utensils } from "lucide-react";
import {
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildFaqJsonLd,
  PLATFORM_FEATURES,
} from "@/lib/seo/engine";

export function generateStaticParams() {
  return PLATFORM_FEATURES.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const feature = PLATFORM_FEATURES.find((f) => f.slug === slug);
  if (!feature) return {};

  const canonical = buildCanonicalUrl(`/features/${feature.slug}`);
  return {
    title: `${feature.title} | TableOS`,
    description: feature.summary,
    alternates: { canonical },
    openGraph: {
      title: `${feature.title} | TableOS`,
      description: feature.summary,
      url: canonical,
      type: "website",
    },
  };
}

export default async function FeatureDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const feature = PLATFORM_FEATURES.find((f) => f.slug === slug);
  if (!feature) notFound();

  const breadcrumb = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Features", path: "/features" },
    { name: feature.shortTitle, path: `/features/${feature.slug}` },
  ]);
  const faqJsonLd = buildFaqJsonLd(feature.faqs);

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
              <Utensils className="h-4.5 w-4.5" />
            </span>
            <span className="text-sm font-bold tracking-tight">TableOS</span>
          </Link>
          <Link
            href="/register"
            className="inline-flex h-9 items-center rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            Start Free Workspace
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
        <Link
          href="/features"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All Features
        </Link>

        <section className="space-y-4">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {feature.title}
          </h1>
          <p className="text-base leading-relaxed text-zinc-600">{feature.summary}</p>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="text-lg font-bold">Key Capabilities</h2>
          <ul className="mt-4 space-y-2.5">
            {feature.benefits.map((b) => (
              <li key={b} className="flex items-start gap-2.5 text-sm text-zinc-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </section>

        {feature.faqs.length > 0 && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <h2 className="text-lg font-bold">Frequently Asked Questions</h2>
            <div className="mt-4 space-y-4">
              {feature.faqs.map((faq) => (
                <div key={faq.question}>
                  <h3 className="text-sm font-bold text-zinc-900">{faq.question}</h3>
                  <p className="mt-1 text-sm text-zinc-600">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-zinc-900 p-6 text-white">
          <div>
            <h2 className="text-lg font-bold">Ready to run your restaurant on TableOS?</h2>
            <p className="mt-1 text-xs text-zinc-300">
              Create your isolated restaurant workspace in under a minute.
            </p>
          </div>
          <Link
            href="/register"
            className="inline-flex h-10 items-center rounded-xl bg-amber-500 px-5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
          >
            Create Restaurant Workspace
          </Link>
        </section>
      </main>
    </div>
  );
}
