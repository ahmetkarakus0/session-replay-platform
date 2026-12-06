import Link from "next/link";
import { NewProjectForm } from "./NewProjectForm";

export const metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <Link
        href="/projects"
        className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        ← Projects
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">New project</h1>
        <p className="text-sm text-[var(--muted)]">
          A public key is generated automatically; you can edit the origin list
          later.
        </p>
      </header>
      <NewProjectForm />
    </div>
  );
}
