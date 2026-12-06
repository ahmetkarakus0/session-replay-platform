"use client";

import { useState } from "react";

export function CopyButton({
  text,
  label = "Kopyala",
}: {
  text: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      className="rounded border border-[var(--border)] px-2 py-1 text-xs font-medium hover:bg-[var(--background)]"
    >
      {copied ? "Kopyalandı" : label}
    </button>
  );
}
