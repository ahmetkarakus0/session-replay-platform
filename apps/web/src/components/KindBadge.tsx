import type { ErrorKind } from "@/lib/shared";

const LABELS: Record<ErrorKind | "console-error", string> = {
  js: "js",
  promise: "promise",
  console: "console",
  manual: "manual",
  "console-error": "console.error",
};

export function KindBadge({
  kind,
}: {
  kind: ErrorKind | "console-error";
}) {
  return (
    <span className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-[var(--muted)]">
      {LABELS[kind]}
    </span>
  );
}
