import Link from "next/link";
import { getMe } from "@/lib/auth";
import { logoutAction } from "@/app/logout/actions";

export async function HeaderAuth() {
  const me = await getMe();

  if (!me) {
    return (
      <div className="ml-auto flex items-center gap-3 text-[var(--muted)]">
        <Link href="/login" className="hover:text-[var(--foreground)]">
          Log in
        </Link>
        <Link href="/register" className="hover:text-[var(--foreground)]">
          Sign up
        </Link>
      </div>
    );
  }

  return (
    <div className="ml-auto flex items-center gap-3">
      <span className="hidden text-[var(--muted)] sm:inline">{me.email}</span>
      <form action={logoutAction}>
        <button
          type="submit"
          className="text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          Log out
        </button>
      </form>
    </div>
  );
}
