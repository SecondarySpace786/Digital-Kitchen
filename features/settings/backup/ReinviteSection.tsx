"use client";

import React, { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { requestJson } from "./api";
import { fieldClass, Section } from "./parts";

export interface RestoredStaff {
  id: string;
  name: string;
  email: string;
  role: string;
}

function Row({ member, onDone }: { member: RestoredStaff; onDone: () => void }) {
  const { toast } = useToast();
  const [email, setEmail] = useState(member.email.endsWith("@restored.invalid") ? "" : member.email);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await requestJson("/reinvite", "POST", { userId: member.id, email, password });
      toast({ variant: "success", title: `${member.name} can sign in now` });
      onDone();
    } catch (error) {
      toast({ variant: "error", title: "Could not reinvite", description: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={invite} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
      <span className="truncate text-xs font-semibold text-zinc-800">
        {member.name} <span className="font-normal text-zinc-500">{member.role}</span>
      </span>
      <input type="email" required aria-label={`Email for ${member.name}`} placeholder="Sign-in email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} />
      <input type="password" required minLength={8} autoComplete="new-password" aria-label={`Password for ${member.name}`} placeholder="Temporary password" className={fieldClass} value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button type="submit" size="sm" variant="outline" isLoading={saving}>Activate</Button>
    </form>
  );
}

export function ReinviteSection({ staff, onDone }: { staff: RestoredStaff[]; onDone: () => void }) {
  if (!staff.length) return null;
  return (
    <Section title={`Restored staff awaiting reinvite (${staff.length})`} icon={<UserPlus className="h-4 w-4" />}>
      <div className="space-y-3">
        {staff.map((member) => <Row key={member.id} member={member} onDone={onDone} />)}
      </div>
    </Section>
  );
}
