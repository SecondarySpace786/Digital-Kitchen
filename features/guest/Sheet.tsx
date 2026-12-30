"use client";

import React from "react";
import { BottomSheet, type SheetProps } from "@/components/ui/BottomSheet";
import { useGuest } from "./guest-context";

/** The bottom sheet in the guest's language and reading direction. */
export function Sheet(props: SheetProps) {
  const { t, dir } = useGuest();
  return <BottomSheet {...props} closeLabel={t("close")} dir={dir} />;
}
