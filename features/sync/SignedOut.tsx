"use client";

import { useEffect } from "react";
import { signedOut } from "@/lib/offline/sign-out";

/** The sign-in page is where every session ends, so the till on this device closes there. */
export function SignedOut() {
  useEffect(() => void signedOut(), []);
  return null;
}
