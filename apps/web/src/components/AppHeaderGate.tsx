"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const AUTH_PATHS = new Set(["/login", "/register"]);

export function AppHeaderGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (AUTH_PATHS.has(pathname)) return null;
  return children;
}
