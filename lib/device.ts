const BROWSERS = [
  ["Edg/", "Edge"],
  ["OPR/", "Opera"],
  ["Chrome/", "Chrome"],
  ["Firefox/", "Firefox"],
  ["Safari/", "Safari"],
] as const;

const SYSTEMS = [
  ["Android", "Android"],
  ["iPhone", "iPhone"],
  ["iPad", "iPad"],
  ["Windows", "Windows"],
  ["Mac OS", "Mac"],
  ["Linux", "Linux"],
] as const;

/** A readable device name from a user agent, such as "Chrome on Windows". */
export function describeDevice(userAgent: string | null): string {
  const find = (list: ReadonlyArray<readonly [string, string]>, fallback: string) =>
    list.find(([marker]) => userAgent?.includes(marker))?.[1] ?? fallback;
  return `${find(BROWSERS, "Browser")} on ${find(SYSTEMS, "unknown device")}`;
}
