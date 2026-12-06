import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Giriş" };

async function Gate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const me = await getMe();
  if (me) redirect("/projects");

  const sp = await searchParams;
  const next =
    sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//")
      ? sp.next
      : "/projects";
  return <LoginForm next={next} reason={sp.reason ?? null} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-16">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Giriş</h1>
        <p className="text-sm text-[var(--muted)]">
          Dashboard&apos;a erişmek için oturum aç.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-[var(--muted)]">Yükleniyor…</p>}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
