"use server";

import { redirect } from "next/navigation";
import { setSessionCookieFromApi } from "@/lib/auth";

export type AuthFormState = {
  error: string | null;
};

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

function mapAuthError(code: string | undefined): string {
  switch (code) {
    case "invalid_credentials":
      return "Incorrect email or password.";
    case "too_many_attempts":
      return "Too many failed attempts. Try again later.";
    case "invalid_input":
      return "Invalid input. Check your email and password.";
    default:
      return "Login failed. Please try again.";
  }
}

export async function loginAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "").trim() || "/projects";

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } catch {
    return { error: "Could not reach the API. Is it running?" };
  }

  if (!res.ok) {
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: string };
      code = body.error;
    } catch {
      /* ignore */
    }
    return { error: mapAuthError(code) };
  }

  const set = await setSessionCookieFromApi(res.headers);
  if (!set) {
    return { error: "Could not set the session cookie." };
  }

  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/projects";
  redirect(safeNext);
}
