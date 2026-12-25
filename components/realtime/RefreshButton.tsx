"use client";

import React, { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

export function RefreshButton({
  onRefresh,
  busy = false,
  className,
  label = "Refresh",
}: {
  onRefresh: () => unknown;
  busy?: boolean;
  className?: string;
  label?: string;
}) {
  const { toast } = useToast();
  const [running, setRunning] = useState(false);
  const spinning = busy || running;

  const handleClick = async () => {
    setRunning(true);
    try {
      await onRefresh();
    } catch {
      toast({ variant: "error", title: "Could not refresh", description: "Check your connection." });
    } finally {
      setRunning(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      disabled={spinning}
      onClick={() => void handleClick()}
      leftIcon={<RefreshCw className={cn("h-3.5 w-3.5", spinning && "animate-spin")} />}
    >
      {label}
    </Button>
  );
}
