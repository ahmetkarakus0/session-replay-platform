import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Not found</h1>
      <p className="text-sm text-[var(--muted)]">
        The requested resource does not exist or does not belong to this project.
      </p>
      <Link
        href="/"
        className="text-sm font-medium underline underline-offset-2"
      >
        Back to projects
      </Link>
    </div>
  );
}
