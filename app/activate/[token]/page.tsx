import React from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AuthCard } from "@/features/auth/AuthCard";
import { SetCredentialForm } from "@/features/auth/SetCredentialForm";
import { describeInvitation } from "@/services/credential.service";

async function Invitation({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const invitee = await describeInvitation((await params).token);
  if (!invitee) {
    return (
      <p className="text-sm text-zinc-600">
        This link has expired or was already used. Ask your manager for a new one, or{" "}
        <Link href="/login" className="font-semibold text-amber-700">sign in</Link>.
      </p>
    );
  }
  const { token } = await params;
  return (
    <>
      <p className="mb-4 text-sm text-zinc-600">
        {invitee.name}, your Employee ID for {invitee.restaurant?.name} is <strong>{invitee.employeeCode}</strong>.
      </p>
      <SetCredentialForm token={token} needs={{ pin: true, password: true }} />
    </>
  );
}

export default function ActivatePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <AuthCard title="Set up your account">
      <Invitation params={params} />
    </AuthCard>
  );
}
