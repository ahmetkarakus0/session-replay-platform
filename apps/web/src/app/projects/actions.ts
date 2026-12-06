"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookieHeader } from "@/lib/auth";

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

export type ProjectFormState = {
  error: string | null;
};

async function apiJson(
  path: string,
  method: "POST" | "PATCH",
  body: unknown,
): Promise<Response> {
  const cookie = await cookieHeader();
  return fetch(`${apiBaseUrl()}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
}

export async function createProjectAction(
  _prev: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const originsRaw = String(formData.get("allowedOrigins") ?? "");
  const allowedOrigins = originsRaw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!name) {
    return { error: "Project name is required." };
  }

  let res: Response;
  try {
    const body =
      allowedOrigins.length > 0
        ? { name, allowedOrigins }
        : { name };
    res = await apiJson("/projects", "POST", body);
  } catch {
    return { error: "Could not reach the API." };
  }

  if (res.status === 401) {
    redirect("/session-expired");
  }
  if (!res.ok) {
    let msg = "Could not create project.";
    try {
      const data = (await res.json()) as {
        error?: string;
        value?: string;
      };
      if (data.error === "invalid_origin") {
        msg = `Invalid origin: ${data.value ?? ""}`;
      } else if (data.error === "invalid_input") {
        msg = "Invalid input.";
      }
    } catch {
      /* ignore */
    }
    return { error: msg };
  }

  const project = (await res.json()) as { id: string };
  redirect(`/projects/${project.id}`);
}

export async function updateProjectAction(
  _prev: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const originsRaw = String(formData.get("allowedOrigins") ?? "");
  const allowedOrigins = originsRaw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!id || !name) {
    return { error: "Project name is required." };
  }

  let res: Response;
  try {
    res = await apiJson(`/projects/${encodeURIComponent(id)}`, "PATCH", {
      name,
      allowedOrigins,
    });
  } catch {
    return { error: "Could not reach the API." };
  }

  if (res.status === 401) {
    redirect("/session-expired");
  }
  if (res.status === 404) {
    return { error: "Project not found." };
  }
  if (!res.ok) {
    let msg = "Update failed.";
    try {
      const data = (await res.json()) as {
        error?: string;
        value?: string;
      };
      if (data.error === "invalid_origin") {
        msg = `Invalid origin: ${data.value ?? ""}`;
      }
    } catch {
      /* ignore */
    }
    return { error: msg };
  }

  revalidatePath(`/projects/${id}`);
  return { error: null };
}
