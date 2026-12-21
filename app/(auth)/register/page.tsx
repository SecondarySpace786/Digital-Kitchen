import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isPinAuthMode } from "@/lib/auth-mode";
import { RegisterForm } from "@/features/auth/RegisterForm";
import { AuthShell } from "@/features/auth/AuthShell";

async function RegisterPageContent() {
  await connection();
  if (isPinAuthMode()) {
    redirect("/login");
  }

  return (
    <AuthShell
      wide
      title="Open your restaurant on TableOS"
      description="We set up your private workspace, owner account and default kitchen stations in under a minute."
    >
      <RegisterForm />
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas">
          <div className="skeleton h-10 w-10" />
        </div>
      }
    >
      <RegisterPageContent />
    </Suspense>
  );
}
