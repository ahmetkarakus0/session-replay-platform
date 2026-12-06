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
      return "Bu e-posta zaten kayıtlı.";
    case "invalid_input":
      return "Geçersiz giriş. E-posta biçimi ve parola (8–128 karakter) gerekli.";
    default:
      return "Kayıt başarısız. Tekrar dene.";
  }
}

export async function registerAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "E-posta ve parola gerekli." };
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
    return { error: "API'ye ulaşılamadı. API çalışıyor mu?" };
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
    return { error: "Oturum çerezi alınamadı." };
  }

  redirect("/projects");
}
