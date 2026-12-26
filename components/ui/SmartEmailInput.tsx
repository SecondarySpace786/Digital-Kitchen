"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { DEFAULT_EMAIL_DOMAIN, getEmailError } from "@/lib/email-address";
import { cn } from "@/lib/utils";

interface SmartEmailInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange" | "type" | "className"
  > {
  /** Exactly what was typed. Pass it through resolveEmail() before using it. */
  value: string;
  onChange: (value: string) => void;
  /** Classes for the bordered box that holds the input and the suffix. */
  className?: string;
}

export function SmartEmailInput({
  value,
  onChange,
  onBlur,
  required,
  className,
  placeholder = "Email",
  ...props
}: SmartEmailInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [touched, setTouched] = useState(false);
  const error = getEmailError(value, required);
  const showError = touched && error;

  // Lets the surrounding form block submission without its own email checks.
  useEffect(() => {
    inputRef.current?.setCustomValidity(error ?? "");
  }, [error]);

  return (
    <div className="min-w-0">
      <div
        onClick={() => inputRef.current?.focus()}
        className={cn(
          "flex cursor-text items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs focus-within:border-amber-500",
          className,
          showError && "border-rose-400 focus-within:border-rose-500"
        )}
      >
        <input
          autoComplete="email"
          {...props}
          ref={inputRef}
          type="text"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required={required}
          placeholder={placeholder}
          aria-label={props["aria-label"] ?? placeholder}
          aria-invalid={Boolean(showError)}
          aria-describedby={showError ? errorId : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => {
            setTouched(true);
            onBlur?.(e);
          }}
          onInvalid={(e) => {
            e.preventDefault();
            setTouched(true);
          }}
          className="w-full min-w-0 flex-1 border-0 bg-transparent p-0 outline-none"
        />
        {!value.includes("@") && (
          <span aria-hidden="true" className="shrink-0 select-none text-zinc-400">
            @{DEFAULT_EMAIL_DOMAIN}
          </span>
        )}
      </div>
      {showError && (
        <p id={errorId} role="alert" className="mt-1 text-[11px] font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
