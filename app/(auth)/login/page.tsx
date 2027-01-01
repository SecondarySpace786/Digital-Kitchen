import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { appMetadata, appViewport } from "@/lib/offline/app-metadata";
import { connection } from "next/server";
import { ArrowRight, Sparkles, Utensils } from "lucide-react";
import { getDevPinLength, isPinAuthMode } from "@/lib/auth-mode";
import { UnifiedLoginTabs } from "@/features/auth/UnifiedLoginTabs";
import { SignedOut } from "@/features/sync/SignedOut";
import { PinLoginForm } from "@/features/auth/PinLoginForm";

export const metadata: Metadata = appMetadata;
export const viewport = appViewport;

async function LoginCardContent() {
  await connection();
  const pinMode = isPinAuthMode();
  const defaultPinLength = getDevPinLength();

  if (pinMode) {
    return (
      <>
        <div className="mb-5 text-center">
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            Staff Access
          </span>
          <h1 className="mt-2.5 text-xl font-bold tracking-tight text-zinc-900">
            Enter Workspace PIN
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Unlock your floor map, kitchen display, and restaurant controls.
          </p>
        </div>
        <PinLoginForm defaultPinLength={defaultPinLength} />
        <div className="mt-5 border-t border-zinc-200 pt-4">
          <Link
            href="/dashboard"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100"
          >
            <Sparkles className="h-4 w-4 text-amber-600" />
            Continue as Guest (Full Access)
            <ArrowRight className="h-4 w-4" />
          </Link>
          <p className="mt-2 text-center text-[11px] text-zinc-500">
            Access Floor Map, Orders, Kitchen, Menu &amp; Tables without signing in.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="mb-5 text-center">
        <h1 className="text-xl font-bold tracking-tight text-zinc-900">
          Sign in to your restaurant
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          Choose Owner Login or Staff Login — roles are detected automatically.
        </p>
      </div>
      <UnifiedLoginTabs />
    </>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f8f7f4] px-4 py-10 sm:px-6">
      <SignedOut />
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="motion-enter mb-7 flex items-center justify-center gap-2.5"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shadow-xs">
            <Utensils className="h-5 w-5" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xl font-bold tracking-tight text-zinc-900">
              TableOS
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
              Restaurant OS
            </span>
          </div>
        </Link>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <Suspense
            fallback={
              <div className="space-y-4">
                <div className="mx-auto h-6 w-40 skeleton rounded-lg bg-zinc-100" />
                <div className="mx-auto h-12 w-56 skeleton rounded-xl bg-zinc-100" />
                <div className="grid grid-cols-3 gap-2.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => (
                    <div
                      key={i}
                      className="h-13 skeleton rounded-xl bg-zinc-100"
                    />
                  ))}
                </div>
              </div>
            }
          >
            <LoginCardContent />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
