import { Suspense } from "react";
import Link from "next/link";
import { KindBadge } from "@/components/KindBadge";
import { ApiUnavailableError, fetchErrorGroup } from "@/lib/api";
import {
  formatDateTime,
  formatOffsetMs,
  occurredAtEpochMs,
} from "@/lib/format";

type Props = {
  params: Promise<{ id: string; groupId: string }>;
};

function DetailSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-8 w-2/3 rounded bg-[var(--surface)]" />
      <div className="h-40 rounded border border-[var(--border)] bg-[var(--surface)]" />
      <div className="h-40 rounded border border-[var(--border)] bg-[var(--surface)]" />
    </div>
  );
}

async function ErrorDetail({
  params,
}: {
  params: Promise<{ id: string; groupId: string }>;
}) {
  const { id: projectId, groupId } = await params;

  let group;
  try {
    group = await fetchErrorGroup(projectId, groupId);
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

  const latestStack = group.occurrences.find((o) => o.stack)?.stack ?? null;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <KindBadge kind={group.kind} />
          <span className="font-mono text-sm text-[var(--muted)]">
            ×{group.count}
          </span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {group.message}
        </h1>
        <p className="text-sm text-[var(--muted)]">
          First: {formatDateTime(group.firstSeen)} · Last:{" "}
          {formatDateTime(group.lastSeen)}
        </p>
      </header>

      {latestStack && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Stack (latest occurrence)</h2>
          <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {latestStack}
          </pre>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">
          Occurrences ({group.occurrences.length})
        </h2>
        {group.occurrences.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No records.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-[var(--border)] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">URL</th>
                  <th className="px-3 py-2 font-medium">Offset</th>
                  <th className="px-3 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {group.occurrences.map((o) => (
                  <tr
                    key={o.id}
                    className="border-b border-[var(--border)] last:border-0"
                  >
                    <td className="whitespace-nowrap px-3 py-2">
                      {formatDateTime(o.occurredAt)}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 text-[var(--muted)]">
                      {o.url ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[var(--muted)]">
                      {formatOffsetMs(o.offsetMs)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {o.sessionId ? (
                        <Link
                          href={`/replay?session=${o.sessionId}&t=${occurredAtEpochMs(o.occurredAt)}`}
                          className="font-medium underline-offset-2 hover:underline"
                        >
                          Watch
                        </Link>
                      ) : (
                        <span className="text-[var(--muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">
          Related sessions ({group.sessions.length})
        </h2>
        {group.sessions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No sessions.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-[var(--border)] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Started</th>
                  <th className="px-3 py-2 font-medium">URL</th>
                  <th className="px-3 py-2 font-medium">User</th>
                  <th className="px-3 py-2 font-medium">Errors</th>
                  <th className="px-3 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {group.sessions.map((s) => {
                  const firstOcc = group.occurrences.find(
                    (o) => o.sessionId === s.id,
                  );
                  const t = firstOcc
                    ? occurredAtEpochMs(firstOcc.occurredAt)
                    : null;
                  const href =
                    t !== null
                      ? `/replay?session=${s.id}&t=${t}`
                      : `/replay?session=${s.id}`;
                  return (
                    <tr
                      key={s.id}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="whitespace-nowrap px-3 py-2">
                        {formatDateTime(s.startedAt)}
                      </td>
                      <td className="max-w-xs truncate px-3 py-2 text-[var(--muted)]">
                        {s.url ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-[var(--muted)]">
                        {s.userRef ?? "—"}
                      </td>
                      <td className="px-3 py-2 font-mono">{s.errorCount}</td>
                      <td className="px-3 py-2 text-right">
                        <Link
                          href={href}
                          className="font-medium underline-offset-2 hover:underline"
                        >
                          Watch
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function ErrorGroupPage({ params }: Props) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <Suspense
        fallback={
          <span className="text-sm text-[var(--muted)]">← Errors</span>
        }
      >
        <BackLink params={params} />
      </Suspense>
      <Suspense fallback={<DetailSkeleton />}>
        <ErrorDetail params={params} />
      </Suspense>
    </div>
  );
}

async function BackLink({
  params,
}: {
  params: Promise<{ id: string; groupId: string }>;
}) {
  const { id } = await params;
  return (
    <Link
      href={`/projects/${id}/errors`}
      className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
    >
      ← Errors
    </Link>
  );
}
