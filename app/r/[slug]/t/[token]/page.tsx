import { logError } from "@/lib/log";
import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { QrCode } from "lucide-react";
import { NotFoundError } from "@/lib/errors";
import { getGuestTableExperience } from "@/services/guest.service";
import { GuestTableApp } from "@/features/guest/GuestTableApp";

async function GuestTableContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string; token: string }>;
}) {
  await connection();
  const { slug, token } = await paramsPromise;

  let data: Awaited<ReturnType<typeof getGuestTableExperience>> | null = null;
  let errorMessage: string | null = null;

  try {
    const jar = await cookies();
    data = await getGuestTableExperience(slug, token, (name) => jar.get(name)?.value);
  } catch (error) {
    if (error instanceof NotFoundError) {
      errorMessage = error.message;
    } else {
      logError("GUEST_QR_PAGE_ERROR", error);
      errorMessage =
        "Unable to load this table menu right now. Please make sure the restaurant server and database are running.";
    }
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8f7f4] p-4">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <QrCode className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-zinc-900">
            Table Menu Unavailable
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            {errorMessage ?? "This QR code could not be loaded."}
          </p>
        </div>
      </div>
    );
  }

  return <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ slug, token })}`} closeWhenHidden>
      <GuestTableApp initialData={data} slug={slug} token={token} />
    </RealtimeProvider>;
}

export default function GuestTablePage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] p-4">
          <div className="mx-auto max-w-3xl space-y-3">
            <div className="h-20 skeleton rounded-2xl bg-white border border-zinc-200" />
            <div className="h-44 skeleton rounded-2xl bg-white border border-zinc-200" />
            <div className="h-44 skeleton rounded-2xl bg-white border border-zinc-200" />
          </div>
        </div>
      }
    >
      <GuestTableContent paramsPromise={params} />
    </Suspense>
  );
}
