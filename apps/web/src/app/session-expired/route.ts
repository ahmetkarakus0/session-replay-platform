import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

export async function GET(request: Request): Promise<Response> {
  const url = new URL("/login", request.url);
  url.searchParams.set("reason", "expired");
  const res = NextResponse.redirect(url);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
