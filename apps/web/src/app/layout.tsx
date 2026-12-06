import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "ErrorReplay",
    template: "%s · ErrorReplay",
  },
  description: "Session replay and error tracking dashboard",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="tr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[var(--background)] text-[var(--foreground)]">
        <header className="border-b border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto flex h-12 w-full max-w-5xl items-center gap-6 px-4 text-sm">
            <Link
              href="/"
              className="font-semibold tracking-tight no-underline hover:no-underline"
            >
              ErrorReplay
            </Link>
            <nav className="flex items-center gap-4 text-[var(--muted)]">
              <Link href="/" className="hover:text-[var(--foreground)]">
                Hatalar
              </Link>
              <Link href="/replay" className="hover:text-[var(--foreground)]">
                Replay
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
