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
    case "email_taken":
      return "This email is already registered.";
    case "invalid_input":
      return "Invalid input. Email format and password (8–128 characters) are required.";
    default:
      return "Sign up failed. Please try again.";
  }
}

export async function registerAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}/auth/register`, {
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

  redirect("/projects");
}
