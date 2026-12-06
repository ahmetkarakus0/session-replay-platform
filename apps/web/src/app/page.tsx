import { Suspense } from "react";
import Link from "next/link";
import { KindBadge } from "@/components/KindBadge";
import { ApiUnavailableError, fetchErrorGroups } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { ErrorGroupListItem } from "@/lib/shared";

export const metadata = {
  title: "Hatalar",
};

function ListSkeleton() {
  return (
    <div className="animate-pulse space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="h-12 rounded border border-[var(--border)] bg-[var(--surface)]"
        />
      ))}
    </div>
  );
}

function ErrorTable({ groups }: { groups: ErrorGroupListItem[] }) {
  if (groups.length === 0) {
    return (
      <p className="rounded border border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-sm text-[var(--muted)]">
        Henüz hata yok. Demo sayfasını çalıştırıp hata butonlarına bas.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)]">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-[var(--border)] text-[var(--muted)]">
          <tr>
            <th className="px-3 py-2 font-medium">Mesaj</th>
            <th className="px-3 py-2 font-medium">Kind</th>
            <th className="px-3 py-2 font-medium">Count</th>
            <th className="px-3 py-2 font-medium">İlk</th>
            <th className="px-3 py-2 font-medium">Son</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr
              key={g.id}
              className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--background)]"
            >
              <td className="max-w-md truncate px-3 py-2">
                <Link
                  href={`/errors/${g.id}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {g.message}
                </Link>
              </td>
              <td className="px-3 py-2">
                <KindBadge kind={g.kind} />
              </td>
              <td className="px-3 py-2 font-mono tabular-nums">{g.count}</td>
              <td className="whitespace-nowrap px-3 py-2 text-[var(--muted)]">
                {formatDateTime(g.firstSeen)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-[var(--muted)]">
                {formatDateTime(g.lastSeen)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function ErrorList() {
  let groups: ErrorGroupListItem[];
  try {
    ({ groups } = await fetchErrorGroups(50));
  } catch (err) {
    const message =
      err instanceof ApiUnavailableError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Liste yüklenemedi.";
    return (
      <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
        {message}
      </p>
    );
  }

  return <ErrorTable groups={groups} />;
}

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Hatalar</h1>
        <p className="text-sm text-[var(--muted)]">
          Son görülen hata grupları. Detaya tıklayıp ilgili kaydı izle.
        </p>
      </header>
      <Suspense fallback={<ListSkeleton />}>
        <ErrorList />
      </Suspense>
    </div>
  );
}
