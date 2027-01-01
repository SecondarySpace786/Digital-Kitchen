import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Breadcrumbs } from "@/features/public-site/parts";
import { SiteFooter, SiteHeader } from "@/features/public-site/SiteFrame";
import { findFeature, PLATFORM_FEATURES } from "@/lib/seo/features";
import { breadcrumbs, faqJsonLd } from "@/lib/seo/json-ld";
import { NOT_LISTED, pageMetadata } from "@/lib/seo/metadata";

interface Props { params: Promise<{ slug: string }> }

const CARD = "rounded-2xl border border-zinc-200 bg-white p-6";

export const generateStaticParams = () => PLATFORM_FEATURES.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const feature = findFeature((await params).slug);
  return feature ? pageMetadata({ title: `${feature.title} | TableOS`, description: feature.description, path: `/features/${feature.slug}` }) : NOT_LISTED;
}

export default async function FeaturePage({ params }: Props) {
  const feature = findFeature((await params).slug);
  if (!feature) notFound();
  const path = [{ name: "Home", path: "/" }, { name: "Features", path: "/features" }, { name: feature.name, path: `/features/${feature.slug}` }];

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <JsonLd data={breadcrumbs(path)} />
      <JsonLd data={faqJsonLd(feature.faqs)} />
      <SiteHeader width="max-w-4xl" />
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
        <Breadcrumbs steps={path} />
        <section className="space-y-4">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{feature.heading}</h1>
          <p className="text-base leading-relaxed text-zinc-700">{feature.intro}</p>
        </section>

        <section aria-labelledby="steps" className={CARD}>
          <h2 id="steps" className="text-lg font-bold">How it works</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-2">
            {feature.steps.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-amber-400">{i + 1}</span>
                <div><h3 className="text-sm font-bold">{step.title}</h3><p className="mt-0.5 text-sm text-zinc-600">{step.text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="included" className={CARD}>
          <h2 id="included" className="text-lg font-bold">What is included</h2>
          <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {feature.capabilities.map((text) => <li key={text} className="flex items-start gap-2.5 text-sm text-zinc-700"><CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{text}</li>)}
          </ul>
        </section>

        <section aria-labelledby="questions" className={CARD}>
          <h2 id="questions" className="text-lg font-bold">Questions restaurants ask</h2>
          <div className="mt-4 space-y-4">
            {feature.faqs.map((faq) => <div key={faq.question}><h3 className="text-sm font-bold">{faq.question}</h3><p className="mt-1 text-sm text-zinc-600">{faq.answer}</p></div>)}
          </div>
        </section>

        <section aria-labelledby="related" className="space-y-3">
          <h2 id="related" className="text-lg font-bold">Works together with</h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {feature.related.map(findFeature).map((other) => other && (
              <li key={other.slug}>
                <Link href={`/features/${other.slug}`} className="block h-full rounded-2xl border border-zinc-200 bg-white p-4 hover:border-amber-400">
                  <h3 className="text-sm font-bold">{other.name}</h3>
                  <p className="mt-1 text-xs text-zinc-600">{other.heading}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-zinc-900 p-6 text-white">
          <div>
            <h2 className="text-lg font-bold">Try it with your own menu</h2>
            <p className="mt-1 text-xs text-zinc-300">Create a workspace for your restaurant and add your first dishes.</p>
          </div>
          <Link href="/register" className="inline-flex h-10 items-center rounded-xl bg-amber-500 px-5 text-xs font-bold text-zinc-950 hover:bg-amber-400">Create your restaurant</Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
