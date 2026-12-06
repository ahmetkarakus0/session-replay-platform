import "server-only";
import { notFound, redirect } from "next/navigation";
import { cookieHeader } from "@/lib/auth";
import type {
  ErrorGroupDetail,
  ErrorGroupListResponse,
  Me,
  ProjectDTO,
  ProjectListResponse,
} from "@/lib/shared";

export class ApiUnavailableError extends Error {
  constructor(message = "Could not reach the API. Is it running?") {
    super(message);
    this.name = "ApiUnavailableError";
  }
}

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const cookie = await cookieHeader();
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  try {
    return await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiUnavailableError();
  }
}

function handleAuth(res: Response): void {
  if (res.status === 401) {
    redirect("/session-expired");
  }
}

export async function fetchMe(): Promise<Me | null> {
  const res = await apiFetch("/auth/me");
  if (res.status === 401) return null;
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) return null;
  return (await res.json()) as Me;
}

export async function fetchProjects(): Promise<ProjectListResponse> {
  const res = await apiFetch("/projects");
  handleAuth(res);
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load projects (HTTP ${res.status}).`);
  }
  return (await res.json()) as ProjectListResponse;
}

export async function fetchProject(id: string): Promise<ProjectDTO> {
  const res = await apiFetch(`/projects/${encodeURIComponent(id)}`);
  handleAuth(res);
  if (res.status === 404 || res.status === 400) notFound();
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load project (HTTP ${res.status}).`);
  }
  return (await res.json()) as ProjectDTO;
}

export async function fetchErrorGroups(
  projectId: string,
  limit = 50,
): Promise<ErrorGroupListResponse> {
  const res = await apiFetch(
    `/projects/${encodeURIComponent(projectId)}/errors?limit=${limit}`,
  );
  handleAuth(res);
  if (res.status === 404 || res.status === 400) notFound();
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load error list (HTTP ${res.status}).`);
  }
  return (await res.json()) as ErrorGroupListResponse;
}

export async function fetchErrorGroup(
  projectId: string,
  groupId: string,
): Promise<ErrorGroupDetail> {
  const res = await apiFetch(
    `/projects/${encodeURIComponent(projectId)}/errors/${encodeURIComponent(groupId)}`,
  );
  handleAuth(res);
  if (res.status === 404 || res.status === 400) {
    notFound();
  }
  if (res.status === 502 || res.status >= 500) {
    throw new ApiUnavailableError();
  }
  if (!res.ok) {
    throw new Error(`Failed to load error detail (HTTP ${res.status}).`);
  }
  return (await res.json()) as ErrorGroupDetail;
}
