import React from "react";
import Link from "next/link";
import { Utensils } from "lucide-react";

export function AuthShell({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f8f7f4] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <Link href="/" className="motion-enter mb-7 flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shadow-xs">
            <Utensils className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-zinc-900">TableOS</span>
        </Link>
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-5 text-center">
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">{title}</h1>
            <p className="mt-1 text-xs text-zinc-500">{hint}</p>
          </div>
          {children}
          <p className="mt-5 text-center text-xs">
            <Link href="/login" className="font-semibold text-amber-700 hover:text-amber-800 underline underline-offset-2">
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
