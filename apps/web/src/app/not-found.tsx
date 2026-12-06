import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Bulunamadı</h1>
      <p className="text-sm text-[var(--muted)]">
        İstenen kaynak yok veya bu projeye ait değil.
      </p>
      <Link
        href="/"
        className="text-sm font-medium underline underline-offset-2"
      >
        Hata listesine dön
      </Link>
    </div>
  );
}
