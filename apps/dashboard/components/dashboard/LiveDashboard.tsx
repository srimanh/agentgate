"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { SectionLabel } from "@/components/ui";
import {
  computeStats,
  filterEvents,
  withCounts,
  type FeedEvent,
  type FeedFilter,
} from "@/lib/feed";
import { useEvents, useVerdictCounts } from "@/lib/use-live";
import { hasBrowserDb } from "@/lib/supabase-browser";
import { demoEvents } from "@/lib/demo";
import { ApprovalsPanel } from "./ApprovalsPanel";
import { ConnectionIndicator } from "./ConnectionIndicator";
import { FeedFilters } from "./FeedFilters";
import { FeedTable } from "./FeedTable";
import { StatsPanel } from "./StatsPanel";

/** Ids that arrived after the first render batch, so only live rows animate in. */
function useFreshIds(rows: FeedEvent[], loaded: boolean): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!loaded) return;
    if (!seen.current) {
      seen.current = new Set(rows.map((r) => r.id));
      return;
    }
    const added = rows.filter((r) => !seen.current!.has(r.id)).map((r) => r.id);
    if (added.length === 0) return;
    added.forEach((id) => seen.current!.add(id));
    setFresh(new Set(added));
  }, [rows, loaded]);
  return fresh;
}

export function LiveDashboard({ demo = false }: { demo?: boolean }) {
  const live = useEvents();
  // Decided from build-time env (not hook status) so SSR already renders demo rows: no layout shift.
  const useDemo = demo && !hasBrowserDb();
  const [demoRows] = useState(() => (demo ? demoEvents(Date.now()) : []));
  const rows = useDemo ? demoRows : live.rows;
  const loaded = useDemo || live.loaded;
  const [filter, setFilter] = useState<Required<FeedFilter>>({
    verdict: "all",
    tool: "all",
    search: "",
  });
  const fresh = useFreshIds(rows, loaded);
  const shown = useMemo(() => filterEvents(rows, filter), [rows, filter]);
  // Stats recompute when rows change; 24h window uses the time of that change.
  const counts = useVerdictCounts(useDemo ? null : live.lastEventAt);
  const stats = useMemo(
    () => withCounts(computeStats(rows, Date.now()), useDemo ? null : counts),
    [rows, counts, useDemo],
  );
  const lastAt = live.lastEventAt ?? (rows[0] && loaded ? Date.parse(rows[0].created_at) : null);

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="ag-label">AgentGate · Console</p>
          <h1 className="font-display text-4xl font-semibold tracking-tightest sm:text-5xl">
            Live activity
          </h1>
        </div>
        <ConnectionIndicator status={useDemo ? "demo" : live.status} lastAt={lastAt} />
      </header>

      {live.status === "offline" && !useDemo && <NotConnected />}
      {live.status === "error" && (
        <p role="alert" className="border border-block/50 bg-block/10 p-3 text-sm text-block">
          {live.error}
        </p>
      )}

      <section aria-labelledby="stats" className="flex flex-col gap-4">
        <SectionLabel index="01">
          <span id="stats">Policy verdicts · Last 24 hours</span>
        </SectionLabel>
        <StatsPanel stats={stats} />
      </section>

      {/* DSH-4 read-only pending approvals panel (uses `useApprovals()` + `useEvents()`). */}
      <div data-slot="approvals-panel">
        <ApprovalsPanel />
      </div>

      <section aria-labelledby="feed" className="flex flex-col gap-4">
        <SectionLabel index="02">
          <span id="feed">Feed</span>
        </SectionLabel>
        <p className="text-sm text-muted">
          Policy verdict is the initial decision. Open an ASK event to see its approval outcome.
        </p>
        <FeedFilters value={filter} onChange={setFilter} />
        {!loaded && live.status !== "offline" ? (
          <FeedSkeleton />
        ) : rows.length === 0 ? (
          <Empty
            title="No agent actions yet."
            hint="Run `npx agentgate init` in a repo, then let your agent work. Rows appear here the moment they are checked."
          />
        ) : shown.length === 0 ? (
          <Empty
            title="Nothing matches these filters."
            hint="Clear the search or pick another verdict."
          />
        ) : (
          <FeedTable rows={shown} fresh={fresh} demo={useDemo} />
        )}
        <p className="ag-label">
          Showing {shown.length} of {rows.length} · newest first
        </p>
      </section>
    </div>
  );
}

function NotConnected() {
  return (
    <div className="border border-ask/40 bg-ask/5 p-4 text-sm">
      <p className="ag-label text-ask">Not connected</p>
      <p className="mt-2 text-muted">
        Set <code className="text-text">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code className="text-text">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then rebuild. Preview with
        sample rows at{" "}
        <a className="text-text underline" href="?demo=1">
          ?demo=1
        </a>
        .
      </p>
    </div>
  );
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col gap-2 border border-dashed border-line px-6 py-12 text-center">
      <p className="font-display text-xl">{title}</p>
      <p className="mx-auto max-w-md text-sm text-muted">{hint}</p>
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading events"
      className="border border-line bg-surface"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex gap-4 border-b border-line/70 px-3 py-3 last:border-0">
          {[12, 10, 8, 40, 10, 14].map((w, j) => (
            <span
              key={j}
              className="ag-skeleton h-3 bg-text/10"
              style={{ width: `${w}%`, animationDelay: `${i * 80}ms` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
