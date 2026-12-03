import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/approvals";
import { getSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";

export const runtime = "nodejs";

/** DSH-7: clear the dashboard session cookie with matching cookie attributes. */
export async function POST() {
  const res = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    ...getSessionCookieOptions(0),
    expires: new Date(0),
  });
  return res;
}
