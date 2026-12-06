"use client";

import { useActionState } from "react";
import Link from "next/link";
import { registerAction, type AuthFormState } from "./actions";

const initial: AuthFormState = { error: null };

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(registerAction, initial);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.error && (
        <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
          {state.error}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">E-posta</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 outline-none focus:border-[var(--muted)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Parola</span>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 outline-none focus:border-[var(--muted)]"
        />
        <span className="text-xs text-[var(--muted)]">En az 8 karakter</span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Kaydediliyor…" : "Kayıt ol"}
      </button>
      <p className="text-sm text-[var(--muted)]">
        Zaten hesabın var mı?{" "}
        <Link href="/login" className="underline-offset-2 hover:underline">
          Giriş yap
        </Link>
      </p>
    </form>
  );
}
