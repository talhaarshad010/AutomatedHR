import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Middleware to protect `/post-hiring/*` routes.
 *
 * Checks for a Supabase auth token in cookies or Authorization header.
 * In development mode (no Supabase configured), this passes through
 * to allow UI development without auth.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only protect /post-hiring routes
  if (!pathname.startsWith("/post-hiring")) {
    return NextResponse.next();
  }

  // Check for Supabase auth cookie (set by @supabase/auth-helpers)
  const supabaseAuthCookie = request.cookies.getAll().find((cookie) =>
    cookie.name.includes("sb-") && cookie.name.includes("-auth-token")
  );

  // Check for Authorization header
  const authHeader = request.headers.get("authorization");

  // In development: allow access if no Supabase URL is configured
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || supabaseUrl === "https://your-project.supabase.co") {
    // Dev mode — no auth enforcement
    return NextResponse.next();
  }

  // If no auth token found, redirect to login
  if (!supabaseAuthCookie && !authHeader) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/post-hiring/:path*"],
};
