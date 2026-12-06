import { Suspense } from "react";
import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { ApiUnavailableError, fetchProject } from "@/lib/api";
import { EditProjectForm } from "./EditProjectForm";

type Props = { params: Promise<{ id: string }> };

function sdkUrl(): string {
  return process.env.SDK_URL ?? process.env.API_URL ?? "http://localhost:4000";
}

function DetailSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-8 w-1/2 rounded bg-[var(--surface)]" />
      <div className="h-24 rounded border border-[var(--border)] bg-[var(--surface)]" />
    </div>
  );
}

async function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let project;
  try {
    project = await fetchProject(id);
  } catch (err) {
    if (err instanceof ApiUnavailableError) {
      return (
        <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
          {err.message}
        </p>
      );
    }
    throw err;
  }

  const snippet = `<script src="${sdkUrl()}/sdk.js" data-key="${project.publicKey}"></script>`;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {project.name}
          </h1>
          <p className="font-mono text-xs text-[var(--muted)] break-all">
            {project.publicKey}
          </p>
        </div>
        <Link
          href={`/projects/${project.id}/errors`}
          className="rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90"
        >
          Hatalar
        </Link>
      </header>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Public key</h2>
          <CopyButton text={project.publicKey} />
        </div>
        <code className="block overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs">
          {project.publicKey}
        </code>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Snippet</h2>
          <CopyButton text={snippet} />
        </div>
        <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs whitespace-pre-wrap">
          {snippet}
        </pre>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Ayarlar</h2>
        <EditProjectForm
          id={project.id}
          name={project.name}
          allowedOrigins={project.allowedOrigins}
        />
      </section>
    </div>
  );
}

export default function ProjectPage({ params }: Props) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <Link
        href="/projects"
        className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        ← Projeler
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <ProjectDetail params={params} />
      </Suspense>
    </div>
  );
}
