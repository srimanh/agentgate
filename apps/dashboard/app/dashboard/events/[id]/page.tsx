import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { GridBackground } from "@/components/ui";
import { EventDetail } from "@/components/dashboard/EventDetail";
import { LogoutButton } from "@/components/dashboard/LogoutButton";
import { demoEvents } from "@/lib/demo";
import { isEventId } from "@/lib/feed";

export const metadata = { title: "Event — AgentGate" };
export const dynamic = "force-dynamic";

/**
 * Real HTTP 404 for bad or unknown ids. Uses the public anon key (RLS read, same
 * scope as the browser), never the service role. On query errors we don't 404;
 * the client view shows a generic error instead.
 */
async function eventExists(id: string, demo: boolean): Promise<boolean> {
  if (!isEventId(id)) return false;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return demo ? demoEvents(Date.now()).some((e) => e.id === id) : true;
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { count, error } = await db
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("id", id);
  if (error) {
    console.error("[agentgate] event lookup failed", error);
    return true;
  }
  return (count ?? 0) > 0;
}

// DSH-2: event detail. Client fetch with the anon key so no server secrets are needed.
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ demo?: string }>;
}) {
  const [{ id }, { demo }] = await Promise.all([params, searchParams]);
  const isDemo = demo === "1";
  if (!(await eventExists(id, isDemo))) notFound();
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
      <EventDetail id={id} demo={isDemo} />
    </main>
  );
}
