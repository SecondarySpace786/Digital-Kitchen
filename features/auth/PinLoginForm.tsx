"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { ArrowRight, Delete, Lock, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

interface PinLoginFormProps {
  defaultPinLength?: 4 | 6;
}

export function PinLoginForm({ defaultPinLength = 4 }: PinLoginFormProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [pinLength, setPinLength] = useState<4 | 6>(defaultPinLength);
  const [pin, setPin] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeTrigger, setShakeTrigger] = useState(0);

  const triggerError = useCallback((message: string) => {
    setErrorMessage(message);
    setShakeTrigger((prev) => prev + 1);
  }, []);

  const handleDigitPress = useCallback(
    (digit: string) => {
      if (isSubmitting) return;
      setErrorMessage(null);
      setPin((prev) => (prev.length < pinLength ? prev + digit : prev));
    },
    [isSubmitting, pinLength]
  );

  const handleBackspace = useCallback(() => {
    if (isSubmitting) return;
    setErrorMessage(null);
    setPin((prev) => prev.slice(0, -1));
  }, [isSubmitting]);

  const handleClear = useCallback(() => {
    if (isSubmitting) return;
    setErrorMessage(null);
    setPin("");
  }, [isSubmitting]);

  const handleModeSwitch = useCallback(
    (nextLength: 4 | 6) => {
      if (isSubmitting || nextLength === pinLength) return;
      setErrorMessage(null);
      setPinLength(nextLength);
      setPin((prev) => prev.slice(0, nextLength));
    },
    [isSubmitting, pinLength]
  );

  const submitPin = useCallback(async () => {
    if (isSubmitting) return;

    if (pin.length !== pinLength) {
      triggerError(`Please enter all ${pinLength} digits of your PIN.`);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await signIn("credentials", {
        pin,
        redirect: false,
      });


      if (!result || !result.ok || result.error) {
        setPin("");

        console.error("[PIN_LOGIN_RESULT]", {
          result,
          error: result?.error,
          status: result?.status,
          ok: result?.ok,
        });

        if (result?.error === "CredentialsSignin") {
          triggerError("Incorrect PIN. Please check your PIN and try again.");
        } else {
          triggerError(
            `Unable to sign in (${result?.error || "Invalid authentication response"}). Please check configuration.`
          );
        }

        return;
      }


      toast({
        variant: "success",
        title: "Access granted",
        description: "Opening your Smart Restaurant OS dashboard...",
      });
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      console.error("[PIN_LOGIN_EXCEPTION]", err);
      triggerError("Unable to verify PIN right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, pin, pinLength, router, toast, triggerError]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        handleDigitPress(event.key);
        return;
      }

      if (event.key === "Backspace") {
        event.preventDefault();
        handleBackspace();
        return;
      }

      if (event.key === "Escape" || event.key === "Delete") {
        event.preventDefault();
        handleClear();
        return;
      }

      if (event.key === "Enter" && target?.tagName !== "BUTTON") {
        event.preventDefault();
        void submitPin();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBackspace, handleClear, handleDigitPress, submitPin]);

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    void submitPin();
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5" noValidate>
      {/* PIN length selector (4-digit or 6-digit) */}
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500">
          <Lock className="h-3.5 w-3.5 text-amber-600" />
          PIN Length
        </span>
        <div
          role="group"
          aria-label="Select PIN digit length"
          className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-0.5"
        >
          {([4, 6] as const).map((len) => {
            const active = pinLength === len;
            return (
              <button
                key={len}
                type="button"
                onClick={() => handleModeSwitch(len)}
                disabled={isSubmitting}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                  active
                    ? "bg-white text-zinc-900 shadow-2xs"
                    : "text-zinc-500 hover:text-zinc-800"
                )}
              >
                {len} Digits
              </button>
            );
          })}
        </div>
      </div>

      {/* Masked PIN indicator dots */}
      <div
        key={shakeTrigger}
        aria-label={`PIN entry: ${pin.length} of ${pinLength} digits entered`}
        className={cn(
          "flex items-center justify-center gap-2.5 py-2",
          shakeTrigger > 0 && errorMessage && "animate-pin-shake"
        )}
      >
        {Array.from({ length: pinLength }).map((_, index) => {
          const isFilled = index < pin.length;
          const isCurrent = index === pin.length && !errorMessage;
          return (
            <div
              key={index}
              className={cn(
                "flex items-center justify-center rounded-xl border transition-all duration-150",
                pinLength === 6 ? "h-12 w-10 sm:h-13 sm:w-11" : "h-13 w-12",
                errorMessage
                  ? "border-rose-300 bg-rose-50/60"
                  : isFilled
                    ? "border-zinc-900 bg-zinc-900/[0.04]"
                    : isCurrent
                      ? "border-zinc-400 bg-white ring-2 ring-amber-500/20"
                      : "border-zinc-200 bg-[#f8f7f4]"
              )}
            >
              {isFilled ? (
                <span className="h-3.5 w-3.5 rounded-full bg-zinc-900 animate-pin-dot" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-zinc-300/80" />
              )}
            </div>
          );
        })}
      </div>

      {/* Friendly error banner */}
      {errorMessage && (
        <div
          role="alert"
          className="motion-enter rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-center text-xs font-medium text-rose-700"
        >
          {errorMessage}
        </div>
      )}

      {/* Numeric keypad (0-9, Clear, Backspace) */}
      <div
        role="group"
        aria-label="PIN numeric keypad"
        className="grid grid-cols-3 gap-2.5"
      >
        {KEYPAD_DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={isSubmitting}
            onClick={() => handleDigitPress(digit)}
            className="flex h-13 items-center justify-center rounded-xl border border-zinc-200 bg-white text-lg font-semibold text-zinc-900 shadow-2xs transition-all duration-150 hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.97] active:bg-zinc-100 disabled:opacity-50 cursor-pointer select-none sm:h-14"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={isSubmitting || pin.length === 0}
          onClick={handleClear}
          className="flex h-13 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-700 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer select-none sm:h-14"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Clear
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => handleDigitPress("0")}
          className="flex h-13 items-center justify-center rounded-xl border border-zinc-200 bg-white text-lg font-semibold text-zinc-900 shadow-2xs transition-all duration-150 hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.97] active:bg-zinc-100 disabled:opacity-50 cursor-pointer select-none sm:h-14"
        >
          0
        </button>

        <button
          type="button"
          disabled={isSubmitting || pin.length === 0}
          onClick={handleBackspace}
          aria-label="Backspace"
          className="flex h-13 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer select-none sm:h-14"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>

      {/* Explicit Login button */}
      <Button
        type="submit"
        size="lg"
        className="w-full"
        isLoading={isSubmitting}
        rightIcon={<ArrowRight className="h-4 w-4" />}
      >
        Login
      </Button>

      <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-zinc-500">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        <span>
          Temporary PIN access enabled · Press digits on screen or keyboard
        </span>
      </div>
    </form>
  );
}
