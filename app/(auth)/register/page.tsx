import React, { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Utensils } from "lucide-react";
import { isPinAuthMode } from "@/lib/auth-mode";
import { RegisterForm } from "@/features/auth/RegisterForm";

async function RegisterPageContent() {
  await connection();
  if (isPinAuthMode()) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f8f7f4] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/"
          className="mb-7 flex items-center justify-center gap-2.5"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shadow-xs">
            <Utensils className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-zinc-900">
            TableOS
          </span>
        </Link>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">
              Create your restaurant workspace
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Provision your isolated restaurant account, owner access, and
              default kitchen stations in under a minute.
            </p>
          </div>
          <RegisterForm />
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f8f7f4]">
          <div className="h-10 w-10 animate-pulse rounded-xl bg-zinc-200" />
        </div>
      }
    >
      <RegisterPageContent />
    </Suspense>
  );
}
