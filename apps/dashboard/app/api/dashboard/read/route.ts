import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, serverProject } from "@/lib/approvals";
import { hasDashboardSession } from "@/lib/dashboard-session";
import { APPROVAL_FIELDS, EVENT_FIELDS, projectEvents } from "@/lib/dashboard-data";
import { INITIAL_LIMIT, isEventId } from "@/lib/feed";
import { serverDb } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE_HEADERS });

export async function GET(req: Request) {
  if (!(await hasDashboardSession())) return json({ error: "Unauthorized" }, 401);

  const params = new URL(req.url).searchParams;
  const view = params.get("view") ?? "events";
  const id = params.get("id") ?? "";
  if (!["events", "approvals", "detail", "counts"].includes(view)) {
    return json({ error: "Invalid dashboard view" }, 400);
  }
  if (view === "detail" && !isEventId(id)) return json({ error: "Event not found" }, 404);

  try {
    const db = serverDb();
    const project = serverProject();
    const approvals = () =>
      db
        .from("approvals")
        .select(`${APPROVAL_FIELDS},events!inner(project)`)
        .eq("events.project", project);

    if (view === "counts") {
      const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const counts = await Promise.all(
        (["allow", "ask", "block"] as const).map((decision) =>
          db
            .from("events")
            .select("id", { count: "exact", head: true })
            .eq("project", project)
            .eq("decision", decision)
            .gte("created_at", since),
        ),
      );
      if (counts.some((r) => r.error)) throw new Error("Counts query failed");
      return json({
        allow: counts[0].count ?? 0,
        ask: counts[1].count ?? 0,
        block: counts[2].count ?? 0,
      });
    }
    if (view === "detail") {
      const event = await projectEvents(db, project).eq("id", id).maybeSingle();
      if (event.error) throw event.error;
      if (!event.data) return json({ error: "Event not found" }, 404);
      const history = await approvals()
        .eq("event_id", id)
        .order("created_at", { ascending: true })
        .limit(INITIAL_LIMIT);
      if (history.error) throw history.error;
      return json({
        event: event.data,
        approvals: (history.data ?? []).map(({ events: _events, ...row }) => row),
      });
    }
    if (view === "approvals") {
      const result = await approvals()
        .order("created_at", { ascending: false })
        .limit(INITIAL_LIMIT);
      if (result.error) throw result.error;
      return json({ rows: (result.data ?? []).map(({ events: _events, ...row }) => row) });
    }
    const result = await db
      .from("events")
      .select(EVENT_FIELDS)
      .eq("project", project)
      .order("created_at", { ascending: false })
      .limit(INITIAL_LIMIT);
    if (result.error) throw result.error;
    return json({ rows: result.data ?? [] });
  } catch {
    console.error("[agentgate] Private dashboard read failed");
    return json({ error: "Could not load dashboard data" }, 500);
  }
}
