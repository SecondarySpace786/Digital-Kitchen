import Link from "next/link";
import { ProblemScreen } from "@/components/ui/ProblemScreen";

export default function NotFound() {
  return (
    <ProblemScreen title="Page not found" text="The link may be old or incomplete. At a table, scan the QR code again or ask the staff.">
      <Link href="/" className="inline-flex h-10 items-center rounded-xl border border-zinc-900 bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800">
        Go to the start page
      </Link>
    </ProblemScreen>
  );
}
