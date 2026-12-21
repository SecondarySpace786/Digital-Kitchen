import React from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  className?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  isLoading?: boolean;
  className?: string;
  /** Drops the outer card chrome when the table sits inside another panel. */
  bare?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  emptyTitle = "No records found",
  emptyDescription = "Data will appear here once records are created.",
  emptyAction,
  isLoading = false,
  className,
  bare = false,
}: DataTableProps<T>) {
  const frame = bare
    ? ""
    : "overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs";

  if (isLoading) {
    return (
      <div className={cn(frame, "space-y-2.5 p-4", className)} aria-busy="true">
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="skeleton h-10 w-full" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center px-6 py-12 text-center",
          !bare && "rounded-2xl border border-dashed border-zinc-300 bg-white",
          className
        )}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400">
          <Inbox className="h-5 w-5" />
        </span>
        <p className="mt-3 text-sm font-semibold text-zinc-900">{emptyTitle}</p>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">
          {emptyDescription}
        </p>
        {emptyAction && <div className="mt-4">{emptyAction}</div>}
      </div>
    );
  }

  return (
    <div className={cn(frame, className)}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50/70">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    "whitespace-nowrap px-4 py-2.5 text-xs font-medium text-zinc-500",
                    col.className
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {data.map((row) => (
              <tr
                key={keyExtractor(row)}
                className="transition-colors hover:bg-zinc-50/70"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn("px-4 py-3 text-zinc-700", col.className)}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
