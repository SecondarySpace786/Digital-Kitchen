import React, { useId } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { matchState } from "@/lib/secret-match";

const STYLES = {
  match: {
    border: "border-emerald-500 focus:border-emerald-600 focus:ring-emerald-500/20",
    text: "text-emerald-700",
    Icon: CheckCircle2,
    verdict: "match",
  },
  mismatch: {
    border: "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20",
    text: "text-rose-600",
    Icon: AlertTriangle,
    verdict: "do not match",
  },
} as const;

/**
 * Live checking for a "confirm" field. Spread `inputProps` on that input and
 * put `message` directly below it.
 */
export function useSecretMatch(value: string, confirm: string, noun: "Passwords" | "PINs" = "Passwords") {
  const id = useId();
  const state = matchState(value, confirm);
  const style = state === "idle" ? null : STYLES[state];

  return {
    state,
    matches: state === "match",
    inputProps: style
      ? {
          className: style.border,
          "aria-invalid": state === "mismatch",
          "aria-describedby": id,
          "data-match": state,
        }
      : {},
    // Always rendered, so screen readers hear the text when it appears.
    message: (
      <p id={id} role="status" className={style ? `mt-1.5 text-xs font-medium ${style.text}` : "sr-only"}>
        {style && (
          <span key={state} className="motion-enter flex items-center gap-1.5">
            <style.Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {noun} {style.verdict}.
          </span>
        )}
      </p>
    ),
  };
}
