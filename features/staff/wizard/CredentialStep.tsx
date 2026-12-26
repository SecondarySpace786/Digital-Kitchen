"use client";

import React from "react";
import { SecretFields } from "../CredentialFields";
import { FieldError, FieldLabel, SELECT_CLASS, Toggle } from "./fields";
import type { Draft, Errors, Update } from "./draft";

export function CredentialStep({ draft, update, errors }: { draft: Draft; update: Update; errors: Errors }) {
  const pending = draft.status === "PENDING";
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <FieldLabel htmlFor="account-status">Account status</FieldLabel>
        <select id="account-status" className={SELECT_CLASS} value={draft.status} onChange={(e) => update({ status: e.target.value as Draft["status"] })}>
          <option value="ACTIVE">Active: can sign in now</option>
          <option value="INACTIVE">Inactive: cannot sign in yet</option>
          <option value="PENDING">Pending activation: the employee chooses their own details</option>
        </select>
        <FieldError message={errors.status} />
      </div>

      {!pending && (
        <>
          <div className="rounded-2xl border border-zinc-200 p-3">
            <Toggle label="Allow PIN login" hint="Employee ID and a six-digit PIN" checked={draft.usePin} onChange={(usePin) => update({ usePin })} />
            <Toggle label="Allow password login" hint="Employee ID or email, and a password" checked={draft.usePassword} onChange={(usePassword) => update({ usePassword })} />
            <Toggle label="Require a change at first login" checked={draft.mustChangeCredential} onChange={(mustChangeCredential) => update({ mustChangeCredential })} />
            <FieldError message={errors.method} />
          </div>
          {draft.usePin && <SecretFields kind="pin" value={draft.pin} confirm={draft.confirmPin} onChange={(pin, confirmPin) => update({ pin, confirmPin })} error={errors.pin} confirmError={errors.confirmPin} />}
          {draft.usePassword && <SecretFields kind="password" value={draft.password} confirm={draft.confirmPassword} onChange={(password, confirmPassword) => update({ password, confirmPassword })} error={errors.password} confirmError={errors.confirmPassword} />}
          <Toggle label="Also email a secure setup link" hint="Expires after 48 hours; contains no PIN or password" checked={draft.sendInvite} onChange={(sendInvite) => update({ sendInvite })} />
        </>
      )}
    </div>
  );
}
