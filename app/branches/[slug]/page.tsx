import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BranchFinder } from "@/features/public-site/BranchFinder";
import { NotFoundError } from "@/lib/errors";
import { NOT_LISTED, pageMetadata } from "@/lib/seo/metadata";
import { findBranches, findInput } from "@/services/organization/routing.service";

/** The whole page is sent at once, so it can be read without JavaScript. */
export const instant = false;

interface Props { params: Promise<{ slug: string }> }

async function load(params: Props["params"]) {
  await connection();
  return findBranches((await params).slug, findInput.parse({ mode: "VISIT" })).catch((error: unknown) => {
    if (error instanceof NotFoundError) return null;
    throw error;
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return NOT_LISTED;
  const { name, slug } = found.organization;
  const cities = [...new Set(found.rows.flatMap((r) => r.city ?? []))].slice(0, 5).join(", ");
  return pageMetadata({
    title: `${name}: all branches`, description: `Find a ${name} branch near you${cities ? ` in ${cities}` : ""}. Order delivery, collect your food or book a table.`,
    path: `/branches/${slug}`, siteName: name, searchable: found.rows.some((r) => r.listed),
  });
}

export default async function BranchesPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  return <BranchFinder initial={found} />;
}
