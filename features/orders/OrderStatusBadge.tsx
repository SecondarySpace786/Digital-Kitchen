import { Check, CheckCheck, ChefHat } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

const CUES: Record<string, React.ReactNode> = {
  PENDING_APPROVAL: <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />,
  APPROVED: <Check className="motion-pop h-3 w-3" />,
  PREPARING: <ChefHat className="h-3 w-3 animate-pulse" />,
  READY: <Check className="motion-pop h-3 w-3" />,
  SERVED: <CheckCheck className="motion-pop h-3 w-3" />,
  COMPLETED: <CheckCheck className="motion-pop h-3 w-3" />,
};

/** Key it by status so each change plays once. */
export function OrderStatusBadge({
  status,
  label,
  variant,
}: {
  status: string;
  label: string;
  variant: BadgeProps["variant"];
}) {
  return (
    <Badge variant={variant} className={cn("motion-pop gap-1", status === "CANCELLED" && "motion-flash")}>
      {CUES[status]}
      {label}
    </Badge>
  );
}
