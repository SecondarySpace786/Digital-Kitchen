"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Input } from "@/components/ui/Input";

type Props = Omit<React.ComponentProps<typeof Input>, "type" | "rightElement" | "leftIcon">;

/** A password field with a lock icon and a show/hide eye. */
export function PasswordInput(props: Props) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <Input
      {...props}
      type={visible ? "text" : "password"}
      leftIcon={<Lock className="h-4 w-4" />}
      rightElement={
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
        >
          <Icon className="motion-pop h-4 w-4" />
        </button>
      }
    />
  );
}
