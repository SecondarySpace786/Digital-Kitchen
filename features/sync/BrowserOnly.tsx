"use client";

import React from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { useInBrowser } from "@/features/pos/storage";

/** For screens whose data lives in this browser. */
export const BrowserOnly = ({ children }: { children: React.ReactNode }) => (useInBrowser() ? children : <PageSkeleton />);
