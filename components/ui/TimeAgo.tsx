import { formatRelativeTime } from "@/lib/utils";

/** "5m ago". The server and browser read the clock at different moments, so their text may differ. */
export function TimeAgo({ date }: { date: Date | string }) {
  return (
    <time dateTime={new Date(date).toISOString()} suppressHydrationWarning>
      {formatRelativeTime(date)}
    </time>
  );
}
