export type Platform = "windows" | "android" | "apple" | "mac";

/** An iPad calls itself a Mac, but no Mac has a touch screen. */
export function platformOf(userAgent: string, touchPoints: number): Platform | null {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "apple";
  if (/macintosh/i.test(userAgent)) return touchPoints > 1 ? "apple" : "mac";
  return /windows/i.test(userAgent) ? "windows" : null;
}
