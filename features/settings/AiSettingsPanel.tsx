"use client";

import React, { useState } from "react";
import { Bot, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

export function AiSettingsPanel({
  initialAiAssistantEnabled,
  initialAiMenuEnabled,
}: {
  initialAiAssistantEnabled: boolean;
  initialAiMenuEnabled: boolean;
}) {
  const { toast } = useToast();
  const [aiAssistantEnabled, setAiAssistantEnabled] = useState(
    initialAiAssistantEnabled
  );
  const [aiMenuEnabled, setAiMenuEnabled] = useState(initialAiMenuEnabled);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Follow the saved settings when the page reloads them.
  const [saved, setSaved] = useState({ initialAiAssistantEnabled, initialAiMenuEnabled });
  if (
    saved.initialAiAssistantEnabled !== initialAiAssistantEnabled ||
    saved.initialAiMenuEnabled !== initialAiMenuEnabled
  ) {
    setSaved({ initialAiAssistantEnabled, initialAiMenuEnabled });
    setAiAssistantEnabled(initialAiAssistantEnabled);
    setAiMenuEnabled(initialAiMenuEnabled);
  }

  const updateToggle = async (
    key: "aiAssistantEnabled" | "aiMenuEnabled",
    nextVal: boolean
  ) => {
    setSavingKey(key);
    if (key === "aiAssistantEnabled") setAiAssistantEnabled(nextVal);
    else setAiMenuEnabled(nextVal);

    try {
      const res = await fetch("/api/restaurant/ai-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: nextVal }),
      });
      const payload = await res.json();
      if (!res.ok) {
        if (key === "aiAssistantEnabled") setAiAssistantEnabled(!nextVal);
        else setAiMenuEnabled(!nextVal);
        toast({
          variant: "error",
          title: "Could not update AI setting",
          description: payload?.error?.message ?? "Please try again.",
        });
        return;
      }

      window.dispatchEvent(
        new CustomEvent("tableos-ai-settings-changed", {
          detail: {
            aiAssistantEnabled: payload.aiAssistantEnabled,
            aiMenuEnabled: payload.aiMenuEnabled,
          },
        })
      );

      toast({
        variant: "success",
        title:
          key === "aiAssistantEnabled"
            ? `TableOS AI Assistant ${nextVal ? "Enabled" : "Disabled"}`
            : `Customer AI Menu ${nextVal ? "Enabled" : "Disabled"}`,
      });
    } catch {
      if (key === "aiAssistantEnabled") setAiAssistantEnabled(!nextVal);
      else setAiMenuEnabled(!nextVal);
      toast({
        variant: "error",
        title: "Network error",
        description: "Could not reach server.",
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
          <Sparkles className="h-4.5 w-4.5 text-amber-600" />
          AI Assistants Control
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          Turn ON or OFF the Staff Dashboard AI Assistant and the Customer QR AI
          Menu Chatbot anytime.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
              <Bot className="h-4 w-4 text-amber-600 shrink-0" />
              TableOS AI Assistant
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Staff &amp; owner chatbot in dashboard for sales, team, tables
              &amp; orders.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={aiAssistantEnabled}
            disabled={savingKey === "aiAssistantEnabled"}
            onClick={() =>
              void updateToggle("aiAssistantEnabled", !aiAssistantEnabled)
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60",
              aiAssistantEnabled ? "bg-emerald-600" : "bg-zinc-300"
            )}
          >
            <span
              className={cn(
                "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                aiAssistantEnabled ? "translate-x-6" : "translate-x-1"
              )}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
              <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
              Customer AI Menu
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Floating AI dish finder chatbot on the customer QR dining menu.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={aiMenuEnabled}
            disabled={savingKey === "aiMenuEnabled"}
            onClick={() => void updateToggle("aiMenuEnabled", !aiMenuEnabled)}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60",
              aiMenuEnabled ? "bg-emerald-600" : "bg-zinc-300"
            )}
          >
            <span
              className={cn(
                "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                aiMenuEnabled ? "translate-x-6" : "translate-x-1"
              )}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
