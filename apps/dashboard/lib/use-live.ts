"use client";
import { useEffect, useState } from "react";
import { type FeedApproval, type FeedEvent, type VerdictCounts } from "@/lib/feed";

export type LiveStatus = "loading" | "live" | "offline" | "error" | "disconnected";

interface LiveState<T> {
  rows: T[];
  status: LiveStatus;
  error: string | null;
  loaded: boolean;
  lastEventAt: number | null;
}

export const GENERIC_ERROR = "Could not load dashboard data. Try again shortly.";
const POLL_MS = 3000;

function useLive<T extends { created_at: string }>(
  view: "events" | "approvals",
  enabled: boolean,
): LiveState<T> {
  const [state, setState] = useState<LiveState<T>>({
    rows: [],
    status: enabled ? "loading" : "offline",
    error: null,
    loaded: false,
    lastEventAt: null,
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      let signedOut = false;
      try {
        const response = await fetch(`/api/dashboard/read?view=${view}`, {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.status === 401) {
          signedOut = true;
          if (!controller.signal.aborted) {
            setState({
              rows: [],
              status: "error",
              loaded: true,
              error: "Session expired. Sign in again to see dashboard data.",
              lastEventAt: null,
            });
          }
          return;
        }
        if (!response.ok) throw new Error("Dashboard read failed");
        const { rows } = (await response.json()) as { rows: T[] };
        if (controller.signal.aborted) return;
        setState((previous) => ({
          rows,
          status: "live",
          loaded: true,
          error: null,
          lastEventAt:
            rows[0] && (rows[0].created_at !== previous.rows[0]?.created_at || !previous.loaded)
              ? Date.parse(rows[0].created_at)
              : previous.lastEventAt,
        }));
      } catch {
        if (!controller.signal.aborted) {
          setState((previous) => ({
            ...previous,
            status: "error",
            error: GENERIC_ERROR,
            loaded: true,
          }));
        }
      } finally {
        if (!controller.signal.aborted && !signedOut) timer = setTimeout(poll, POLL_MS);
      }
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled, view]);

  return state;
}

export function useEvents(enabled = true) {
  return useLive<FeedEvent>("events", enabled);
}

export function useApprovals(enabled = true) {
  return useLive<FeedApproval>("approvals", enabled);
}

export function useVerdictCounts(tick: unknown, enabled = true): VerdictCounts | null {
  const [counts, setCounts] = useState<VerdictCounts | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch("/api/dashboard/read?view=counts", {
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (response) => {
        const next = response.ok ? ((await response.json()) as VerdictCounts) : null;
        if (!controller.signal.aborted) setCounts(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [enabled, tick]);
  return counts;
}
