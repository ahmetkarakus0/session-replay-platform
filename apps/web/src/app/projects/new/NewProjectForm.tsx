"use client";

import { useActionState } from "react";
import { createProjectAction, type ProjectFormState } from "../actions";

const initial: ProjectFormState = { error: null };

export function NewProjectForm() {
  const [state, formAction, pending] = useActionState(
    createProjectAction,
    initial,
  );

  return (
    <form action={formAction} className="flex max-w-lg flex-col gap-4">
      {state.error && (
        <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
          {state.error}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Name</span>
        <input
          name="name"
          required
          maxLength={120}
          placeholder="My App"
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 outline-none focus:border-[var(--muted)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Allowed origins (optional)</span>
        <textarea
          name="allowedOrigins"
          rows={4}
          placeholder={"http://localhost:8080\nhttps://app.example.com"}
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs outline-none focus:border-[var(--muted)]"
        />
        <span className="text-xs text-[var(--muted)]">
          Separate with newlines or commas. Leave empty and SDK ingest will be
          rejected.
        </span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create"}
      </button>
    </form>
  );
}
