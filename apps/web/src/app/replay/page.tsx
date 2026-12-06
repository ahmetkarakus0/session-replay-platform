import { Suspense } from "react";
import { ReplayClient } from "./ReplayClient";

export default function ReplayPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-8 text-sm text-[var(--muted)]">
          Yükleniyor…
        </div>
      }
    >
      <ReplayClient />
    </Suspense>
  );
}
