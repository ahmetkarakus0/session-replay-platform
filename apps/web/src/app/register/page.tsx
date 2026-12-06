import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { RegisterForm } from "./RegisterForm";

export const metadata = { title: "Sign up" };

async function Gate() {
  const me = await getMe();
  if (me) redirect("/projects");
  return <RegisterForm />;
}

export default function RegisterPage() {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-16">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Sign up</h1>
        <p className="text-sm text-[var(--muted)]">
          Create an account and add a project.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-[var(--muted)]">Loading…</p>}>
        <Gate />
      </Suspense>
    </div>
  );
}
