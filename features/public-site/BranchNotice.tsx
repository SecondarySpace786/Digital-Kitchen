import Link from "next/link";
import { MapPin } from "lucide-react";
import { otherBranchesOf } from "@/services/organization/public.service";
import { Words } from "./parts";

/** Says which branch a guest is dealing with, so nobody orders from or books at the wrong one. */
export async function BranchNotice({ venue }: { venue: { id: string; name: string; address: string | null; phone: string | null } | null }) {
  const organization = venue && (await otherBranchesOf(venue.id));
  return organization ? (
    <aside aria-label="Branch" className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
      <p className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" /><span>Branch: <b><Words>{venue.name}</Words></b>{[venue.address, venue.phone].filter(Boolean).map((text) => ` · ${text}`)}</span></span>
        <Link href={`/branches/${organization.slug}`} className="inline-flex min-h-8 items-center font-bold underline">Other branches</Link>
      </p>
    </aside>
  ) : null;
}
