"use client";

import React, { useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";
import type { StaffMember } from "@/services/staff.service";
import { requestJson } from "../request";
import type { TeamOptions } from "../team";
import { AssignmentStep } from "./AssignmentStep";
import { CredentialStep } from "./CredentialStep";
import { createPayload, draftFrom, emptyDraft, profilePayload, STEPS, validateStep, type Draft, type Errors, type StepId } from "./draft";
import { PersonalStep } from "./PersonalStep";
import { ReviewStep } from "./ReviewStep";
import { RoleStep } from "./RoleStep";

const TITLES: Record<StepId, string> = {
  personal: "Personal information",
  role: "Role & permissions",
  assignments: "Work assignments",
  credentials: "Login credentials",
  review: "Review",
};

export interface Saved {
  member: StaffMember;
  invitation?: { sent: boolean; reason?: string } | null;
}

/** Mounted only while open, so every opening starts from a clean draft. */
export function EmployeeWizard({
  member,
  startAt = "personal",
  options,
  isOwner,
  onClose,
  onSaved,
}: {
  member?: StaffMember;
  startAt?: StepId;
  options: TeamOptions;
  isOwner: boolean;
  onClose: () => void;
  onSaved: (saved: Saved) => void;
}) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<Draft>(() => (member ? draftFrom(member) : emptyDraft()));
  // Credentials of an existing account are changed from its own reset actions.
  const steps = STEPS.filter((step) => !member || step !== "credentials");
  const [index, setIndex] = useState(() => Math.max(0, steps.indexOf(startAt)));
  const [errors, setErrors] = useState<Errors>({});
  const [seenIndex, setSeenIndex] = useState(index);
  const [direction, setDirection] = useState("motion-fade-in");
  if (seenIndex !== index) {
    setSeenIndex(index);
    setDirection(index > seenIndex ? "motion-from-right" : "motion-from-left");
  }
  const [saving, setSaving] = useState(false);
  const tempPublicIdsRef = useRef<string[]>([]);
  const step = steps[index];
  const employeeId = member ? (member.employeeCode ?? "") : options.nextEmployeeId;

  const trackTempUpload = (publicId: string) => {
    tempPublicIdsRef.current.push(publicId);
  };

  const handleClose = () => {
    const abandoned = tempPublicIdsRef.current;
    tempPublicIdsRef.current = [];
    for (const publicId of abandoned) {
      void fetch(
        `/api/staff/documents/file?publicId=${encodeURIComponent(publicId)}`,
        { method: "DELETE" }
      ).catch(() => {});
    }
    onClose();
  };

  const update = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors({});
  };

  const next = () => {
    const found = validateStep(step, draft);
    setErrors(found);
    if (!Object.keys(found).length) setIndex(index + 1);
  };

  const submit = async () => {
    for (const [position, id] of steps.entries()) {
      const found = validateStep(id, draft);
      if (!Object.keys(found).length) continue;
      setErrors(found);
      setIndex(position);
      return;
    }
    setSaving(true);
    try {
      const saved = member
        ? await requestJson<Saved>(`/api/staff/${member.id}`, "PATCH", profilePayload(draft, isOwner))
        : await requestJson<Saved>("/api/staff", "POST", createPayload(draft, isOwner));
      tempPublicIdsRef.current = [];
      onSaved(saved);
    } catch (error) {
      toast({ variant: "error", title: "Could not save", description: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const last = index === steps.length - 1;
  // Strength is checked on click; a missing or different confirmation blocks the button.
  const unconfirmed =
    step === "credentials" &&
    draft.status !== "PENDING" &&
    [
      draft.usePin && [draft.pin, draft.confirmPin],
      draft.usePassword && [draft.password, draft.confirmPassword],
    ].some((pair) => pair && (!pair[0] || pair[0] !== pair[1]));

  return (
    <Modal
      open
      size="xl"
      onClose={handleClose}
      title={member ? `Edit ${member.name}` : "Add team member"}
      description={`Step ${index + 1} of ${steps.length}: ${TITLES[step]}`}
      footer={
        <>
          <Button variant="outline" onClick={handleClose} className="mr-auto">Cancel</Button>
          <Button variant="outline" onClick={() => { setErrors({}); setIndex(index - 1); }} disabled={index === 0}>Back</Button>
          {/* Saving from any step keeps small edits quick. */}
          {member && !last && <Button variant="outline" onClick={() => void submit()} isLoading={saving}>Save changes</Button>}
          <Button variant="secondary" onClick={last ? () => void submit() : next} isLoading={saving && last} disabled={unconfirmed}>
            {!last ? "Next" : member ? "Save changes" : "Create employee account"}
          </Button>
        </>
      }
    >
      <ol className="mb-5 flex items-start">
        {steps.map((id, position) => (
          <li key={id} aria-current={position === index ? "step" : undefined} className="relative flex flex-1 flex-col items-center gap-1 text-center">
            {position > 0 && (
              <span aria-hidden className="absolute top-3.5 right-[calc(50%+1.25rem)] h-px w-[calc(100%-2.5rem)] bg-zinc-200">
                <span className={cn("block h-full origin-left bg-amber-600 transition-transform duration-300", position <= index ? "scale-x-100" : "scale-x-0")} />
              </span>
            )}
            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors", position === index ? "border-amber-600 bg-amber-600 text-[#fff]" : position < index ? "border-amber-600 text-amber-700" : "border-zinc-200 text-zinc-500")}>
              {position < index ? <Check className="motion-pop h-3.5 w-3.5" /> : position + 1}
            </span>
            <span className={cn("hidden text-[11px] leading-tight font-semibold sm:block", position === index ? "text-zinc-900" : "text-zinc-500")}>{TITLES[id]}</span>
          </li>
        ))}
      </ol>

      <div key={step} className={direction}>
        {step === "personal" && (
          <PersonalStep
            draft={draft}
            update={update}
            errors={errors}
            employeeId={employeeId}
            onTempUploaded={trackTempUpload}
          />
        )}
        {step === "role" && <RoleStep draft={draft} update={update} roles={options.roles} isOwner={isOwner} />}
        {step === "assignments" && <AssignmentStep draft={draft} update={update} errors={errors} options={options} memberId={member?.id} />}
        {step === "credentials" && <CredentialStep draft={draft} update={update} errors={errors} />}
        {step === "review" && <ReviewStep draft={draft} options={options} employeeId={employeeId} editing={!!member} goTo={(id) => setIndex(steps.indexOf(id))} />}
      </div>
    </Modal>
  );
}
