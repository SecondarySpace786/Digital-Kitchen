"use client";

import { passwordSchema, pinSchema } from "@/lib/validations/employee";
import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import type { StaffMember } from "@/services/staff.service";
import { SecretFields } from "./CredentialFields";
import { requestJson } from "./request";
import { Toggle } from "./wizard/fields";

/** Sets a new PIN or password. `activate` also switches a disabled account back on. */
export function ResetCredentialDialog({
  member,
  kind,
  activate,
  onClose,
  onDone,
}: {
  member: StaffMember;
  kind: "pin" | "password";
  activate?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mustChange, setMustChange] = useState(true);
  const [saving, setSaving] = useState(false);
  const label = kind === "pin" ? "PIN" : "password";
  const schema = kind === "pin" ? pinSchema : passwordSchema;
  const ready = schema.safeParse(value).success && value === confirm;

  const save = async () => {
    if (!ready) return;
    setSaving(true);
    try {
      const url = `/api/staff/${member.id}/actions`;
      await requestJson(url, "POST", {
        action: "set-credentials",
        pin: kind === "pin" ? value : null,
        password: kind === "password" ? value : null,
        mustChangeCredential: mustChange,
      });
      if (activate) await requestJson(url, "POST", { action: "reactivate" });
      toast({ variant: "success", title: activate ? `${member.name} can sign in` : `New ${label} saved` });
      onDone();
    } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={activate ? `Activate ${member.name}` : `Reset ${label}`} description={`${member.name} is signed out of every device.`} footer={
      <>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="secondary" isLoading={saving} disabled={!ready} onClick={() => void save()}>{activate ? "Activate account" : `Save ${label}`}</Button>
      </>
    }>
      <div className="space-y-3">
        <SecretFields kind={kind} value={value} confirm={confirm} onChange={(v, c) => { setValue(v); setConfirm(c); }} />
        <Toggle label="Require a change at next login" checked={mustChange} onChange={setMustChange} />
      </div>
    </Modal>
  );
}
