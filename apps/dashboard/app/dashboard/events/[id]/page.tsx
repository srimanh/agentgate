import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { GridBackground } from "@/components/ui";
import { EventDetail } from "@/components/dashboard/EventDetail";
import { LogoutButton } from "@/components/dashboard/LogoutButton";
import { serverProject } from "@/lib/approvals";
import { hasDashboardDb } from "@/lib/dashboard-data";
import { hasDashboardSession } from "@/lib/dashboard-session";
import { demoEvents } from "@/lib/demo";
import { serverDb } from "@/lib/supabase";
import { isEventId } from "@/lib/feed";

export const metadata = { title: "Event — AgentGate" };
export const dynamic = "force-dynamic";

/** The caller must verify the dashboard session before checking event existence. */
async function eventExists(id: string, demo: boolean, connected: boolean): Promise<boolean> {
  if (!isEventId(id)) return false;
  if (!connected) return demo ? demoEvents(Date.now()).some((e) => e.id === id) : true;
  try {
    const { count, error } = await serverDb()
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("project", serverProject())
      .eq("id", id);
    if (!error) return (count ?? 0) > 0;
  } catch {
    // The read API renders a generic error instead of mistaking a DB failure for a 404.
  }
  return true;
}
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ demo?: string }>;
}) {
  const [{ id }, { demo }] = await Promise.all([params, searchParams]);
  const isDemo = demo === "1";
  if (!(await hasDashboardSession())) {
    const next = `/dashboard/events/${encodeURIComponent(id)}${isDemo ? "?demo=1" : ""}`;
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  const connected = hasDashboardDb();
  if (!(await eventExists(id, isDemo, connected))) notFound();
  return (
    <main className="relative mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-8">
      <GridBackground />
      <nav className="mb-10 flex items-center justify-between gap-4">
        <Link
          href={isDemo ? "/dashboard?demo=1" : "/dashboard"}
          className="ag-label hover:text-text"
        >
          ← Live feed
        </Link>
        <LogoutButton />
      </nav>
      <EventDetail id={id} demo={isDemo} connected={connected} />
    </main>
  );
}
