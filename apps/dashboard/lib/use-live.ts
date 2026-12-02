"use client";
import { useEffect, useReducer } from "react";
import { browserDb, hasBrowserDb } from "@/lib/supabase-browser";
import {
  INITIAL_LIMIT,
  mergeApprovals,
  mergeEvents,
  type FeedApproval,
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
      const channel = db.channel(`live-${table}`);
      for (const ev of events) {
        channel.on(
          "postgres_changes" as never,
          { event: ev, schema: "public", table },
          (payload: { new: T }) => dispatch({ type: "rows", rows: [payload.new], live: true }),
        );
      }
      channel.subscribe((s: string) => {
        if (!alive) return;
        if (s === "SUBSCRIBED") dispatch({ type: "status", status: "live" });
        else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED")
          dispatch({ type: "status", status: "disconnected" });
      });
      cleanup = () => void db.removeChannel(channel);
      db.from(table)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(INITIAL_LIMIT)
        .then(({ data, error }) => {
          if (!alive) return;
          if (error) dispatch({ type: "status", status: "error", error: error.message });
          else dispatch({ type: "rows", rows: (data ?? []) as T[] });
        });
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
