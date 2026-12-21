import React, { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight } from "lucide-react";
import { getDevPinLength, isPinAuthMode } from "@/lib/auth-mode";
import { LoginForm } from "@/features/auth/LoginForm";
import { PinLoginForm } from "@/features/auth/PinLoginForm";
import { AuthShell } from "@/features/auth/AuthShell";
import { Skeleton } from "@/components/ui/Skeleton";

async function LoginContent() {
  await connection();

  if (isPinAuthMode()) {
    return (
      <AuthShell
        title="Enter your staff PIN"
        description="Unlock the floor map, kitchen display and restaurant controls."
      >
        <PinLoginForm defaultPinLength={getDevPinLength()} />
        <div className="mt-6 border-t border-zinc-200 pt-5">
          <Link
            href="/dashboard"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 shadow-xs transition-colors hover:border-zinc-300 hover:bg-zinc-50"
          >
            Continue as guest
            <ArrowRight className="h-4 w-4" />
          </Link>
          <p className="mt-2 text-center text-xs text-zinc-500">
            Opens the workspace without signing in.
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to run today's service."
    >
      <LoginForm />
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
          <div className="w-full max-w-sm space-y-4">
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
