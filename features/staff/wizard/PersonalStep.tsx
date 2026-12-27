"use client";

import React from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { InternationalPhoneInput } from "@/components/ui/InternationalPhoneInput";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { useToast } from "@/components/ui/ToastProvider";
import { EmployeeDocumentsField } from "../EmployeeDocumentsField";
import { FieldError, FieldLabel } from "./fields";
import type { Draft, Errors, Update } from "./draft";

export function PersonalStep({
  draft,
  update,
  errors,
  employeeId,
  onTempUploaded,
}: {
  draft: Draft;
  update: Update;
  errors: Errors;
  employeeId: string;
  onTempUploaded?: (publicId: string) => void;
}) {
  const { toast } = useToast();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ImageUploadField label="Profile picture" value={draft.avatarUrl} onChange={(avatarUrl) => update({ avatarUrl })} error={errors.avatarUrl} />
      </div>
      <Input label="Full name" name="employee-name" autoComplete="off" required value={draft.name} onChange={(e) => update({ name: e.target.value })} error={errors.name} />
      <div className="flex items-end gap-2">
        <Input label="Employee ID" value={employeeId || "Assigned on save"} readOnly hint="Generated automatically" />
        <Button variant="outline" className="mb-5 h-10" aria-label="Copy employee ID" disabled={!employeeId} onClick={() => void navigator.clipboard.writeText(employeeId).then(() => toast({ variant: "success", title: "Employee ID copied" }))}>
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      <div className="space-y-1.5">
        <FieldLabel>Work email (optional)</FieldLabel>
        <SmartEmailInput name="employee-contact" autoComplete="off" className="h-10 text-sm" value={draft.email} onChange={(email) => update({ email })} />
        <FieldError message={errors.email} />
      </div>
      <div className="space-y-1.5">
        <FieldLabel>Phone / WhatsApp</FieldLabel>
        <InternationalPhoneInput value={draft.phone} onChange={(phone) => update({ phone })} country={draft.country} onCountryChange={(country) => update({ country })} hasError={!!errors.phone} />
        <FieldError message={errors.phone} />
      </div>
      <Input label="Joining date" type="date" value={draft.joinedAt} onChange={(e) => update({ joinedAt: e.target.value })} error={errors.joinedAt} />
      <Input label="Address (optional)" name="employee-address" autoComplete="off" value={draft.address} onChange={(e) => update({ address: e.target.value })} error={errors.address} />
      <div className="sm:col-span-2 pt-1">
        <EmployeeDocumentsField
          documents={draft.documents}
          onChange={(documents) => update({ documents })}
          onTempUploaded={onTempUploaded}
        />
      </div>
    </div>
  );
}
