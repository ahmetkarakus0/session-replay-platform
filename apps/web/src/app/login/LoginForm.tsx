"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction, type AuthFormState } from "./actions";

const initial: AuthFormState = { error: null };

export function LoginForm({
  next,
  reason,
}: {
  next: string;
  reason: string | null;
}) {
  const [state, formAction, pending] = useActionState(loginAction, initial);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      {reason === "expired" && !state.error && (
        <p className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--muted)]">
          Oturumun süresi doldu. Tekrar giriş yap.
        </p>
      )}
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
          autoComplete="current-password"
          className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 outline-none focus:border-[var(--muted)]"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Giriş yapılıyor…" : "Giriş yap"}
      </button>
      <p className="text-sm text-[var(--muted)]">
        Hesabın yok mu?{" "}
        <Link href="/register" className="underline-offset-2 hover:underline">
          Kayıt ol
        </Link>
      </p>
    </form>
  );
}
