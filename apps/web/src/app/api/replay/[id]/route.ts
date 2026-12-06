import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth";

function apiBaseUrl(): string {
  return process.env.API_URL ?? "http://localhost:4000";
}

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/replay/[id]">,
): Promise<Response> {
  const { id } = await ctx.params;
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const headers: HeadersInit = {};
  if (token) {
    headers.cookie = `${SESSION_COOKIE}=${token}`;
  }

  try {
    const upstream = await fetch(
      `${apiBaseUrl()}/sessions/${encodeURIComponent(id)}/events`,
      { cache: "no-store", headers },
    );

    const body = await upstream.text();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("Content-Type") ?? "application/json",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "upstream_unreachable" },
      { status: 502 },
    );
  }
}
