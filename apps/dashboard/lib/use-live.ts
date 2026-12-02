"use client";
import { useEffect, useReducer, useState } from "react";
import { browserDb, hasBrowserDb } from "@/lib/supabase-browser";
import {
  INITIAL_LIMIT,
  mergeApprovals,
  mergeEvents,
  subscribeStep,
  type Decision,
  type FeedApproval,
  type SubState,
  type VerdictCounts,
  type FeedEvent,
} from "@/lib/feed";

export type LiveStatus = "loading" | "live" | "offline" | "error" | "disconnected";

interface LiveState<T> {
  rows: T[];
  status: LiveStatus;
  error: string | null;
  /** True once the initial fetch resolved (rows may still be empty). */
  loaded: boolean;
  lastEventAt: number | null;
}

type Action<T> =
  | { type: "rows"; rows: T[]; live?: boolean }
  | { type: "status"; status: LiveStatus; error?: string };

function makeReducer<T>(merge: (a: T[], b: T[]) => T[]) {
  return (s: LiveState<T>, a: Action<T>): LiveState<T> => {
    if (a.type === "status") return { ...s, status: a.status, error: a.error ?? null };
    return {
      ...s,
      rows: merge(s.rows, a.rows),
      loaded: s.loaded || !a.live,
      lastEventAt: a.live ? Date.now() : s.lastEventAt,
    };
  };
}

const eventsReducer = makeReducer(mergeEvents);
const approvalsReducer = makeReducer(mergeApprovals);

function init<T>(): LiveState<T> {
  return { rows: [], status: "loading", error: null, loaded: false, lastEventAt: null };
}

export const GENERIC_ERROR = "Could not reach the database. Try again shortly.";

/**
 * Initial fetch of the newest rows, then Realtime subscription for new/changed rows.
 * Missing env → "offline" (never throws).
 */
function useLive<T extends { created_at: string }>(
  table: "events" | "approvals",
  events: ("INSERT" | "UPDATE")[],
  reducer: (s: LiveState<T>, a: Action<T>) => LiveState<T>,
): LiveState<T> {
  const [state, dispatch] = useReducer(reducer, undefined, init<T>);

  useEffect(() => {
    if (!hasBrowserDb()) {
      dispatch({ type: "status", status: "offline" });
      return;
    }
    let alive = true;
    let cleanup = () => {};
    void browserDb().then((db) => {
      if (!alive || !db) return;
      const fetchLatest = () =>
        db
          .from(table)
          .select("*")
          .order("created_at", { ascending: false })
          .limit(INITIAL_LIMIT)
          .then(({ data, error }) => {
            if (!alive) return;
            if (error) {
              // Never show raw database errors to users; keep details in the console.
              console.error(`[agentgate] loading ${table} failed`, error);
              dispatch({ type: "status", status: "error", error: GENERIC_ERROR });
            } else dispatch({ type: "rows", rows: (data ?? []) as T[] });
          });
      // Unique topic per hook instance: shared topics let one cleanup drop another's subscription.
      const channel = db.channel(`live-${table}-${crypto.randomUUID()}`);
      for (const ev of events) {
        channel.on(
          "postgres_changes" as never,
          { event: ev, schema: "public", table },
          (payload: { new: T }) => dispatch({ type: "rows", rows: [payload.new], live: true }),
        );
      }
      let sub: SubState = { subscribed: false, dropped: false };
      channel.subscribe((s: string) => {
        if (!alive) return;
        const step = subscribeStep(sub, s);
        sub = step.next;
        if (s === "SUBSCRIBED") dispatch({ type: "status", status: "live" });
        else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED")
          dispatch({ type: "status", status: "disconnected" });
        // Rows inserted while disconnected are not replayed by Realtime.
        if (step.refetch) void fetchLatest();
      });
      cleanup = () => void db.removeChannel(channel);
      void fetchLatest();
    });
    return () => {
      alive = false;
      cleanup();
    };
    // table/events are constants per hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return state;
}

/** API-2: latest events, live via Realtime INSERT. */
export function useEvents() {
  return useLive<FeedEvent>("events", ["INSERT"], eventsReducer);
}

/** API-2: approvals, live via Realtime INSERT + UPDATE. */
export function useApprovals() {
  return useLive<FeedApproval>("approvals", ["INSERT", "UPDATE"], approvalsReducer);
}

const DECISIONS: Decision[] = ["allow", "ask", "block"];

/**
 * DSH-3: exact last-24h counts per verdict via `head: true` count queries (no rows
 * transferred), so stats don't undercount when the feed holds only the newest rows.
 * Refreshes when `tick` changes. Returns null until loaded or when offline/failed.
 */
export function useVerdictCounts(tick: unknown): VerdictCounts | null {
  const [counts, setCounts] = useState<VerdictCounts | null>(null);
  useEffect(() => {
    if (!hasBrowserDb()) return;
    let alive = true;
    const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
    void browserDb().then(async (db) => {
      if (!db || !alive) return;
      const res = await Promise.all(
        DECISIONS.map((d) =>
          db
            .from("events")
            .select("id", { count: "exact", head: true })
            .eq("decision", d)
            .gte("created_at", since),
        ),
      );
      if (!alive) return;
      const failed = res.find((r) => r.error);
      if (failed) {
        console.error("[agentgate] counting events failed", failed.error);
        return;
      }
      setCounts({ allow: res[0].count ?? 0, ask: res[1].count ?? 0, block: res[2].count ?? 0 });
    });
    return () => {
      alive = false;
    };
  }, [tick]);
  return counts;
}
