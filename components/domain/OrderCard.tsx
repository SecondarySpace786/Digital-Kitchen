import { TimeAgo } from "@/components/ui/TimeAgo";
import React from "react";
import { Clock, Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { orderStatusLabel, placeLabel } from "@/lib/order-place";
import { cn, formatCurrency } from "@/lib/utils";

export interface OrderCardProps {
  orderNumber: string;
  tableNumber?: string | null;
  orderType?: string;
  status:
    | "PENDING_APPROVAL"
    | "APPROVED"
    | "PREPARING"
    | "READY"
    | "SERVED"
    | "COMPLETED"
    | "CANCELLED";
  priority?: "NORMAL" | "HIGH" | "RUSH";
  totalAmount: number | string;
  currency?: string;
  itemsSummary: Array<{ name: string; quantity: number }>;
  createdAt: string | Date;
  onAction?: () => void;
  actionLabel?: string;
  className?: string;
}

const statusVariantMap: Record<
  OrderCardProps["status"],
  "warning" | "info" | "brand" | "success" | "neutral" | "danger"
> = {
  PENDING_APPROVAL: "warning",
  APPROVED: "info",
  PREPARING: "brand",
  READY: "success",
  SERVED: "neutral",
  COMPLETED: "success",
  CANCELLED: "danger",
};

export function OrderCard({
  orderNumber,
  tableNumber,
  orderType,
  status,
  priority = "NORMAL",
  totalAmount,
  currency = "USD",
  itemsSummary,
  createdAt,
  onAction,
  actionLabel,
  className,
}: OrderCardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs transition-all hover:border-zinc-300",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-zinc-900">
              {orderNumber}
            </span>
            <Badge variant="neutral">{placeLabel(orderType, tableNumber)}</Badge>
            {priority !== "NORMAL" && (
              <Badge variant="danger">{priority}</Badge>
            )}
          </div>
          <p className="mt-1 flex items-center gap-1 text-xs text-zinc-500">
            <Clock className="h-3 w-3" />
            <TimeAgo date={createdAt} />
          </p>
        </div>
        <Badge variant={statusVariantMap[status]}>
          {orderStatusLabel(status, orderType)}
        </Badge>
      </div>

      <ul className="mt-3 space-y-1 border-t border-zinc-100 pt-3 text-xs text-zinc-700">
        {itemsSummary.slice(0, 4).map((item, index) => (
          <li key={`${item.name}-${index}`} className="flex justify-between">
            <span className="truncate">{item.name}</span>
            <span className="font-mono font-semibold text-zinc-900 ml-2">
              x{item.quantity}
            </span>
          </li>
        ))}
        {itemsSummary.length > 4 && (
          <li className="text-zinc-400">
            +{itemsSummary.length - 4} more items
          </li>
        )}
      </ul>

      <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3">
        <span className="text-sm font-bold text-zinc-900 tabular-nums">
          {formatCurrency(totalAmount, currency)}
        </span>
        {onAction && actionLabel && (
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<Check className="h-3.5 w-3.5" />}
            onClick={onAction}
          >
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
