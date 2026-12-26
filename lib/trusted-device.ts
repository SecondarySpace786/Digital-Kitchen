import { createToken, readToken } from "@/lib/signed-token";

export const DEVICE_COOKIE = "tableos_device";
export const DEVICE_MAX_AGE = 60 * 60 * 24 * 365;

export const createDeviceToken = (restaurantId: string, version: number) =>
  createToken(restaurantId, Date.now() + DEVICE_MAX_AGE * 1000, `device:${version}`);

export function isTrustedDevice(cookieHeader: string, restaurantId: string, version: number): boolean {
  const value = cookieHeader.match(new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE}=([^;]+)`))?.[1];
  const token = value ? readToken(decodeURIComponent(value)) : null;
  return token?.subject === restaurantId && token.matches(`device:${version}`);
}
