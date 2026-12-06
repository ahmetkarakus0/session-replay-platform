import "server-only";
import { notFound } from "next/navigation";
import type {
  ErrorGroupDetail,
  ErrorGroupListResponse,
} from "@/lib/shared";

export class ApiUnavailableError extends Error {
  constructor(message = "API'ye ulaşılamadı. API çalışıyor mu?") {
    super(message);
    this.name = "ApiUnavailableError";
  }
}

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

async function apiFetch(path: string): Promise<Response> {
  try {
    return await fetch(`${apiBaseUrl()}${path}`, { cache: "no-store" });
  } catch {
    throw new ApiUnavailableError();
  }
}

export async function fetchErrorGroups(
  limit = 50,
): Promise<ErrorGroupListResponse> {
  const res = await apiFetch(`/errors?limit=${limit}`);
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) {
    throw new Error(`Hata listesi yüklenemedi (HTTP ${res.status}).`);
  }
  return (await res.json()) as ErrorGroupListResponse;
}

export async function fetchErrorGroup(
  groupId: string,
): Promise<ErrorGroupDetail> {
  const res = await apiFetch(`/errors/${encodeURIComponent(groupId)}`);
  if (res.status === 404) {
    notFound();
  }
  if (res.status === 400) {
    notFound();
  }
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) {
    throw new Error(`Hata detayı yüklenemedi (HTTP ${res.status}).`);
  }
  return (await res.json()) as ErrorGroupDetail;
}
