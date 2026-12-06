"use server";

import { redirect } from "next/navigation";
import { clearSessionCookie, cookieHeader } from "@/lib/auth";

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

export async function logoutAction(): Promise<void> {
  const cookie = await cookieHeader();
  try {
    await fetch(`${apiBaseUrl()}/auth/logout`, {
      method: "POST",
      headers: cookie ? { cookie } : {},
      cache: "no-store",
    });
  } catch {
    /* still clear local cookie */
  }
  await clearSessionCookie();
  redirect("/login");
}
