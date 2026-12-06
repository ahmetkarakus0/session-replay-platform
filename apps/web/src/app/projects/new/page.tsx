import Link from "next/link";
import { NewProjectForm } from "./NewProjectForm";

export const metadata = { title: "Yeni proje" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <Link
        href="/projects"
        className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        ← Projeler
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Yeni proje</h1>
        <p className="text-sm text-[var(--muted)]">
          Public key otomatik üretilir; origin listesini sonra da düzenleyebilirsin.
        </p>
      </header>
      <NewProjectForm />
    </div>
  );
}
