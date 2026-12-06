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
      return "E-posta veya parola hatalı.";
    case "too_many_attempts":
      return "Çok fazla başarısız deneme. Bir süre sonra tekrar dene.";
    case "invalid_input":
      return "Geçersiz giriş. E-posta ve parolayı kontrol et.";
    default:
      return "Giriş başarısız. Tekrar dene.";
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
    return { error: "E-posta ve parola gerekli." };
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

  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/projects";
  redirect(safeNext);
}
