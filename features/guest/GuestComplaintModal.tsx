"use client";

import React, { useState } from "react";
import { Flag, Send } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { COMPLAINT_CATEGORIES } from "@/lib/cx/settings";

interface GuestComplaintModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  token: string;
}

export function GuestComplaintModal({
  open,
  onClose,
  slug,
  token,
}: GuestComplaintModalProps) {
  const { toast } = useToast();
  const [category, setCategory] = useState<string>(COMPLAINT_CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 5) {
      toast({ variant: "error", title: "Please describe the issue briefly." });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/r/${slug}/t/${token}/complaints`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, description: description.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit complaint");
      toast({
        variant: "success",
        title: `Complaint ${data.reference} sent privately`,
        description: "Management has been notified and will assist you shortly.",
      });
      setDescription("");
      onClose();
    } catch (err) {
      toast({
        variant: "error",
        title: err instanceof Error ? err.message : "Failed to submit",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Report an Issue (Private)">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <Flag className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Private complaints are routed directly to restaurant management and are never shown in public reviews.
          </span>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            {COMPLAINT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Details
          </label>
          <textarea
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Tell us what went wrong so we can make it right..."
            className="w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={submitting}>
            <Send className="mr-1.5 h-3.5 w-3.5" />
            Send Privately
          </Button>
        </div>
      </form>
    </Modal>
  );
}
