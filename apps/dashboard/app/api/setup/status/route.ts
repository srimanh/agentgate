import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/approvals";
import { hasDashboardSession } from "@/lib/dashboard-session";
import { getSetupStatus } from "@/lib/setup-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await hasDashboardSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  // This endpoint accepts no client-selected project (or other configuration inputs).
  if (new URL(req.url).search) {
    return NextResponse.json(
      { error: "Query parameters are not supported" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(getSetupStatus(), { headers: NO_STORE_HEADERS });
}
