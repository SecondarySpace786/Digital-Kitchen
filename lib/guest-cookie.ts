import { NextRequest, NextResponse } from "next/server";
import { guestCookieName, type createGuestPass } from "@/lib/guest-access";

export const requestCookies = (request: NextRequest) => (name: string) =>
  request.cookies.get(name)?.value;

export function withGuestPass(
  response: NextResponse,
  tableId: string,
  pass: ReturnType<typeof createGuestPass> | null
) {
  if (!pass) {
    response.cookies.delete(guestCookieName(tableId));
    return response;
  }
  response.cookies.set(guestCookieName(tableId), pass.value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: pass.maxAge,
    path: "/",
  });
  return response;
}
