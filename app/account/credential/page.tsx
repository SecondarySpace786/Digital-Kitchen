import React from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/features/auth/AuthCard";
import { SetCredentialForm } from "@/features/auth/SetCredentialForm";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function ForcedChange() {
  await connection();
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/login");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { mustChangeCredential: true, pinHash: true, passwordHash: true },
  });
  if (!user?.mustChangeCredential) redirect("/dashboard");
  return (
    <>
      <p className="mb-4 text-sm text-zinc-600">Replace the details you were given before you continue.</p>
      <SetCredentialForm needs={{ pin: !!user.pinHash, password: user.passwordHash.startsWith("$2") }} />
    </>
  );
}

export default function ChangeCredentialPage() {
  return (
    <AuthCard title="Choose your own sign-in details">
      <ForcedChange />
    </AuthCard>
  );
}
