import { safeTimeZone } from "@/lib/timezone";

export const formatDate = (date: Date | string, timeZone: string) =>
  new Date(date).toLocaleDateString("en-GB", { timeZone: safeTimeZone(timeZone), day: "numeric", month: "short", year: "numeric" });
