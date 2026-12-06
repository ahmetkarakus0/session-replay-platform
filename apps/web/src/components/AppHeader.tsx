import { Suspense } from "react";
import Link from "next/link";
import { HeaderAuth } from "@/components/HeaderAuth";

export function AppHeader() {
  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto flex h-12 w-full max-w-5xl items-center gap-6 px-4 text-sm">
        <Link
          href="/projects"
          className="font-semibold tracking-tight no-underline hover:no-underline"
        >
          ErrorReplay
        </Link>
        <nav className="flex items-center gap-4 text-[var(--muted)]">
          <Link href="/projects" className="hover:text-[var(--foreground)]">
            Projects
          </Link>
          <Link href="/replay" className="hover:text-[var(--foreground)]">
            Replay
          </Link>
        </nav>
        <Suspense
          fallback={
            <div className="ml-auto h-4 w-24 animate-pulse rounded bg-[var(--border)]" />
          }
        >
          <HeaderAuth />
        </Suspense>
      </div>
    </header>
  );
}
