"use client";

import { useActionState } from "react";
import {
  updateProjectAction,
  type ProjectFormState,
} from "../actions";

const initial: ProjectFormState = { error: null };

export function EditProjectForm({
  id,
  name,
  allowedOrigins,
}: {
  id: string;
  name: string;
  allowedOrigins: string[];
}) {
  const [state, formAction, pending] = useActionState(
    updateProjectAction,
    initial,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={id} />
      {state.error && (
        <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
          {state.error}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Ad</span>
        <input
          name="name"
          required
          defaultValue={name}
          maxLength={120}
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 outline-none focus:border-[var(--muted)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Allowed origins</span>
        <textarea
          name="allowedOrigins"
          rows={4}
          defaultValue={allowedOrigins.join("\n")}
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs outline-none focus:border-[var(--muted)]"
        />
        {allowedOrigins.length === 0 && (
          <span className="text-xs text-[var(--danger-fg)]">
            Boş liste: SDK kayıtları reddedilir.
          </span>
        )}
      </label>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Kaydediliyor…" : "Kaydet"}
      </button>
    </form>
  );
}
