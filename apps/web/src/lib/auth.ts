import "server-only";
import { cookies } from "next/headers";
import type { Me } from "@/lib/shared";

export const SESSION_COOKIE = "er_session";

export interface ParsedSetCookie {
  name: string;
  value: string;
  maxAge?: number;
  path?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
}

/** Minimal Set-Cookie parser for forwarding API session onto the Next origin. */
export function parseSetCookie(header: string): ParsedSetCookie | null {
  const parts = header.split(";").map((p) => p.trim());
  const first = parts[0];
  if (!first) return null;
  const eq = first.indexOf("=");
  if (eq <= 0) return null;
  const name = first.slice(0, eq).trim();
  const value = first.slice(eq + 1).trim();
  if (!name) return null;

  const result: ParsedSetCookie = { name, value };
  for (const part of parts.slice(1)) {
    const lower = part.toLowerCase();
    if (lower.startsWith("max-age=")) {
      const n = Number(part.slice(8));
      if (Number.isFinite(n)) result.maxAge = n;
    } else if (lower.startsWith("path=")) {
      result.path = part.slice(5);
    } else if (lower === "httponly") {
      result.httpOnly = true;
    } else if (lower === "secure") {
      result.secure = true;
    } else if (lower.startsWith("samesite=")) {
      const v = part.slice(9).toLowerCase();
      if (v === "lax" || v === "strict" || v === "none") {
        result.sameSite = v;
      }
    }
  }
  return result;
}

export function pickSessionSetCookie(
  headers: Headers,
): ParsedSetCookie | null {
  const getSetCookie = (
    headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie?.();
  const list =
    getSetCookie && getSetCookie.length > 0
      ? getSetCookie
      : (() => {
          const single = headers.get("set-cookie");
          return single ? [single] : [];
        })();

  for (const raw of list) {
    const parsed = parseSetCookie(raw);
    if (parsed?.name === SESSION_COOKIE) return parsed;
  }
  return null;
}

export async function setSessionCookieFromApi(
  headers: Headers,
): Promise<boolean> {
  const parsed = pickSessionSetCookie(headers);
  if (!parsed) return false;
  const store = await cookies();
  store.set({
    name: SESSION_COOKIE,
    value: parsed.value,
    httpOnly: true,
    sameSite: "lax",
    path: parsed.path ?? "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: parsed.maxAge ?? 60 * 60 * 24 * 7,
  });
  return true;
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function cookieHeader(): Promise<string | undefined> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return undefined;
  return `${SESSION_COOKIE}=${token}`;
}

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

export async function getMe(): Promise<Me | null> {
  const cookie = await cookieHeader();
  if (!cookie) return null;
  try {
    const res = await fetch(`${apiBaseUrl()}/auth/me`, {
      headers: { cookie },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as Me;
  } catch {
    return null;
  }
}
