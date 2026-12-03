import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, sanitizeNextPath, verifySession } from "@/lib/auth";

/**
 * DSH-7: protect `/dashboard` and all nested routes under `/dashboard/*`.
 * Leaves `/`, `/login`, `/events/*`, and `/api/*` untouched.
 */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname !== "/dashboard" && !pathname.startsWith("/dashboard/")) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (await verifySession(token)) {
    return NextResponse.next();
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("next", sanitizeNextPath(`${pathname}${search}`));
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/dashboard", "/dashboard/:path*"],
};
