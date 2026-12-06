import { Suspense } from "react";
import Link from "next/link";
import { ApiUnavailableError, fetchProjects } from "@/lib/api";
import type { ProjectDTO } from "@/lib/shared";

export const metadata = { title: "Projects" };

function ListSkeleton() {
  return (
    <div className="animate-pulse space-y-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="h-14 rounded border border-[var(--border)] bg-[var(--surface)]"
        />
      ))}
    </div>
  );
}

function ProjectList({ projects }: { projects: ProjectDTO[] }) {
  if (projects.length === 0) {
    return (
      <div className="rounded border border-[var(--border)] bg-[var(--surface)] px-4 py-8 text-center">
        <p className="text-sm text-[var(--muted)]">
          No projects yet. Create one to get an SDK snippet.
        </p>
        <Link
          href="/projects/new"
          className="mt-4 inline-block rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          Create project
        </Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[var(--border)] rounded border border-[var(--border)] bg-[var(--surface)]">
      {projects.map((p) => (
        <li key={p.id}>
          <Link
            href={`/projects/${p.id}`}
            className="flex flex-col gap-1 px-4 py-3 hover:bg-[var(--background)] sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="font-medium">{p.name}</span>
            <span className="font-mono text-xs text-[var(--muted)]">
              {p.publicKey}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function ProjectsBody() {
  let projects: ProjectDTO[];
  try {
    ({ projects } = await fetchProjects());
  } catch (err) {
    const message =
      err instanceof ApiUnavailableError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Failed to load list.";
    return (
      <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
        {message}
      </p>
    );
  }
  return <ProjectList projects={projects} />;
}

export default function ProjectsPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-[var(--muted)]">
            Manage your projects; each has its own public key and origin list.
          </p>
        </div>
        <Link
          href="/projects/new"
          className="rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90"
        >
          New project
        </Link>
      </header>
      <Suspense fallback={<ListSkeleton />}>
        <ProjectsBody />
      </Suspense>
    </div>
  );
}
