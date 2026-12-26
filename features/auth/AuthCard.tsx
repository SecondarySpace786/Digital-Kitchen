import React, { Suspense } from "react";

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f8f7f4] px-4 py-10">
      <div className="motion-enter mx-auto w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="mb-4 text-xl font-bold tracking-tight text-zinc-900">{title}</h1>
        <Suspense fallback={<div className="h-40 skeleton rounded-xl bg-zinc-100" />}>{children}</Suspense>
      </div>
    </div>
  );
}
