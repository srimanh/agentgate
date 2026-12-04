"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui";
import { truncate, type FeedApproval, type FeedEvent } from "@/lib/feed";
import { useApprovals, useEvents } from "@/lib/use-live";

export const APPROVAL_COMMAND_MAX_CHARS = 80;

export type DecisionAction = "approve" | "deny";

/** Filter to pending approvals and sort oldest first using `created_at`. */
export function selectPendingApprovals(approvals: FeedApproval[]): FeedApproval[] {
  return approvals
    .filter((a) => a.status === "pending")
    .slice()
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** Format elapsed waiting time since `created_at` (e.g. `waiting 42s`). */
export function formatWaitingTime(createdAtIso: string, nowMs: number): string {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) return "waiting 0s";
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (elapsedSeconds < 60) return `waiting ${elapsedSeconds}s`;
  if (elapsedSeconds < 3600) {
    const minutes = Math.floor(elapsedSeconds / 60);
    const seconds = elapsedSeconds % 60;
    return seconds === 0 ? `waiting ${minutes}m` : `waiting ${minutes}m ${seconds}s`;
  }
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return `waiting ${hours}h ${minutes}m ${seconds}s`;
}

/** POST a human approval decision to the dashboard-authenticated decision endpoint. */
export async function submitApprovalDecision(
  approvalId: string,
  action: DecisionAction,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetchFn(`/api/approvals/${encodeURIComponent(approvalId)}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(10_000),
    });

    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok) {
      if (res.status === 401) {
        return { ok: false, error: "Session expired. Please sign in again." };
      }
      return {
        ok: false,
        error: body?.error ?? `Failed to ${action} approval (HTTP ${res.status}).`,
      };
    }

    if (body?.ok !== true || res.redirected) {
      return { ok: false, error: "Unexpected decision response. Refresh before trying again." };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: `Network error while trying to ${action} approval.`,
    };
  }
}

export interface ApprovalsPanelViewProps {
  pending: FeedApproval[];
  eventById: Map<string, FeedEvent>;
  nowMs: number;
  pendingIds: Record<string, boolean>;
  error: string | null;
  onDecide: (approvalId: string, action: DecisionAction) => void;
}

export function ApprovalsPanelView({
  pending,
  eventById,
  nowMs,
  pendingIds,
  error,
  onDecide,
}: ApprovalsPanelViewProps) {
  return (
    <section aria-labelledby="pending-approvals" className="border border-line bg-surface">
      <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
        <div className="flex items-center gap-3">
          <h2 id="pending-approvals" className="ag-label text-text">
            Pending approvals
          </h2>
          <Badge verdict={pending.length > 0 ? "ask" : "neutral"}>{pending.length}</Badge>
        </div>
      </div>

      {error && (
        <p role="alert" className="border-b border-line bg-block/10 px-4 py-2 text-sm text-block">
          {error}
        </p>
      )}

      {pending.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">No pending approvals</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                {["Agent", "Command", "Rule", "Repository", "Waiting", "Decision"].map((h) => (
                  <th key={h} scope="col" className="ag-label px-3 py-2 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pending.map((approval) => {
                const ev = eventById.get(approval.event_id);
                const command = ev ? truncate(ev.input, APPROVAL_COMMAND_MAX_CHARS) : "—";
                const isSubmitting = Boolean(pendingIds[approval.id]);
                return (
                  <tr
                    key={approval.id}
                    data-approval-id={approval.id}
                    className="border-b border-line/70 last:border-0 hover:bg-text/[0.03]"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5">{ev?.user ?? "—"}</td>
                    <td className="max-w-[26rem] truncate px-3 py-2.5" title={ev?.input}>
                      {ev ? (
                        <>
                          <span aria-hidden className="text-muted">
                            ${" "}
                          </span>
                          {command}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted">{ev?.rule ?? "—"}</td>
                    <td className="max-w-[12rem] truncate px-3 py-2.5 text-muted">
                      {ev?.project ?? "—"}
                    </td>
                    <td
                      className="whitespace-nowrap px-3 py-2.5 tabular-nums text-ask"
                      suppressHydrationWarning
                    >
                      {formatWaitingTime(approval.created_at, nowMs)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          aria-busy={isSubmitting}
                          onClick={() => onDecide(approval.id, "approve")}
                          className="border border-allow/40 bg-allow/10 px-2.5 py-1 font-mono text-xs uppercase tracking-label text-allow transition-colors hover:bg-allow/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          aria-busy={isSubmitting}
                          onClick={() => onDecide(approval.id, "deny")}
                          className="border border-block/50 bg-block/10 px-2.5 py-1 font-mono text-xs uppercase tracking-label text-block transition-colors hover:bg-block/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Deny
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * DSH-4: interactive pending approvals panel backed by authenticated project reads.
 * Decisions use the session-authenticated, same-origin JSON endpoint.
 */
export function ApprovalsPanel({
  connected = true,
  events,
}: {
  connected?: boolean;
  events?: FeedEvent[];
}) {
  const approvalsState = useApprovals(connected);
  const eventsState = useEvents(connected && events === undefined);
  const eventRows = events ?? eventsState.rows;

  const pending = useMemo(() => selectPendingApprovals(approvalsState.rows), [approvalsState.rows]);

  const eventById = useMemo(() => {
    const map = new Map<string, FeedEvent>();
    for (const ev of eventRows) {
      map.set(ev.id, ev);
    }
    return map;
  }, [eventRows]);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (pending.length === 0) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [pending.length]);

  async function handleDecide(approvalId: string, action: DecisionAction) {
    if (inFlightRef.current.has(approvalId)) return;
    inFlightRef.current.add(approvalId);
    setDecisionError(null);
    setPendingIds((prev) => ({ ...prev, [approvalId]: true }));

    let succeeded = false;
    try {
      const result = await submitApprovalDecision(approvalId, action);
      succeeded = result.ok;
      if (!result.ok) {
        setDecisionError(result.error);
      }
    } finally {
      // Keep a confirmed decision locked until the authoritative feed removes it.
      // Realtime can lag or disconnect; re-enabling would invite duplicate decisions.
      if (!succeeded) {
        inFlightRef.current.delete(approvalId);
        setPendingIds((prev) => {
          const next = { ...prev };
          delete next[approvalId];
          return next;
        });
      }
    }
  }

  useEffect(() => {
    const visible = new Set(pending.map((approval) => approval.id));
    for (const id of inFlightRef.current) {
      if (!visible.has(id)) inFlightRef.current.delete(id);
    }
    setPendingIds((previous) => {
      const entries = Object.entries(previous).filter(([id]) => visible.has(id));
      return entries.length === Object.keys(previous).length
        ? previous
        : Object.fromEntries(entries);
    });
  }, [pending]);

  const error = decisionError ?? (approvalsState.status === "error" ? approvalsState.error : null);

  return (
    <ApprovalsPanelView
      pending={pending}
      eventById={eventById}
      nowMs={nowMs}
      pendingIds={pendingIds}
      error={error}
      onDecide={(approvalId, action) => {
        void handleDecide(approvalId, action);
      }}
    />
  );
}
