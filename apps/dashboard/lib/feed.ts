/**
 * API-2 / DSH-1 / DSH-3: pure feed logic shared by the live hooks and pages.
 * No IO so reducers stay deterministic and unit-testable; hooks only wire
 * Supabase fetch + Realtime payloads into these functions.
 */

export type Decision = "allow" | "ask" | "block";
export type Tool = "sql" | "shell" | "http" | "file";
export type ApprovalStatus = "pending" | "approved" | "denied" | "expired";

/** Row of `events` as read by the dashboard (anon key, RLS select). */
export interface FeedEvent {
  id: string;
  created_at: string;
  project: string;
  session_id: string;
  user: string;
  tool: Tool;
  input: string;
  target: string | null;
  decision: Decision;
  rule: string;
  reason: string;
  risk: "low" | "medium" | "high";
  ai_explanation: string | null;
}

/** Row of `approvals`. */
export interface FeedApproval {
  id: string;
  event_id: string;
  status: ApprovalStatus;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
}

/** Initial page size fetched before Realtime takes over. */
export const INITIAL_LIMIT = 100;
/** Memory bound for long-running tabs: oldest rows fall off. */
export const FEED_CAP = 500;

function upsertById<T extends { id: string; created_at: string }>(
  prev: T[],
  incoming: T[],
  cap: number,
): T[] {
  if (incoming.length === 0) return prev;
  const map = new Map<string, T>();
  for (const r of prev) map.set(r.id, r);
  // Incoming wins: Realtime UPDATE payloads carry the latest state.
  for (const r of incoming) map.set(r.id, r);
  return [...map.values()]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, cap);
}

/** Merge new event rows (initial fetch or Realtime INSERT): dedupe, newest first, cap. */
export function mergeEvents(prev: FeedEvent[], incoming: FeedEvent[]): FeedEvent[] {
  return upsertById(prev, incoming, FEED_CAP);
}

/** Merge approval rows (INSERT or UPDATE). */
export function mergeApprovals(prev: FeedApproval[], incoming: FeedApproval[]): FeedApproval[] {
  return upsertById(prev, incoming, FEED_CAP);
}

export interface FeedFilter {
  verdict?: Decision | "all";
  tool?: Tool | "all";
  search?: string;
}

/** Client-side filtering; unknown/empty values match everything. */
export function filterEvents(list: FeedEvent[], f: FeedFilter): FeedEvent[] {
  const q = (f.search ?? "").trim().toLowerCase();
  return list.filter((e) => {
    if (f.verdict && f.verdict !== "all" && e.decision !== f.verdict) return false;
    if (f.tool && f.tool !== "all" && e.tool !== f.tool) return false;
    if (!q) return true;
    return [e.input, e.user, e.rule, e.target ?? "", e.reason].some((s) =>
      s.toLowerCase().includes(q),
    );
  });
}

export interface Stats {
  total: number;
  allow: number;
  ask: number;
  block: number;
  topRules: { rule: string; count: number }[];
}

const DAY_MS = 24 * 3_600_000;

/** Last-24h counts by decision plus top 5 rules (ties broken by name for stable output). */
export function computeStats(list: FeedEvent[], now: number): Stats {
  const s: Stats = { total: 0, allow: 0, ask: 0, block: 0, topRules: [] };
  const rules = new Map<string, number>();
  for (const e of list) {
    if (now - Date.parse(e.created_at) > DAY_MS) continue;
    s.total++;
    s[e.decision]++;
    rules.set(e.rule, (rules.get(e.rule) ?? 0) + 1);
  }
  s.topRules = [...rules.entries()]
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule))
    .slice(0, 5);
  return s;
}

export interface TimelineStep {
  kind: "requested" | "approved" | "denied" | "expired";
  at: string | null;
  by: string | null;
}

/** Approval history as steps: requested → approved/denied/expired. */
export function approvalTimeline(a: FeedApproval): TimelineStep[] {
  const steps: TimelineStep[] = [{ kind: "requested", at: a.created_at, by: null }];
  if (a.status !== "pending") steps.push({ kind: a.status, at: a.decided_at, by: a.decided_by });
  return steps;
}

/** Truncate by code point with an ellipsis. */
export function truncate(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : s;
}

/** Compact "4s ago" style label; future clamps to 0s. */
export function relativeAgo(then: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - then) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Event ids are UUIDs; anything else is a 404 without touching the database. */
export function isEventId(id: string): boolean {
  return UUID_RE.test(id);
}

/** Detail link. Demo mode must carry `?demo=1` so the detail page may show sample rows. */
export function eventHref(id: string, demo: boolean): string {
  return `/dashboard/events/${encodeURIComponent(id)}${demo ? "?demo=1" : ""}`;
}

export interface SubState {
  subscribed: boolean;
  dropped: boolean;
}

/**
 * Realtime status transition. Rows inserted while the channel was down are never
 * replayed, so a SUBSCRIBED that follows a drop (after the first one) must refetch.
 */
export function subscribeStep(s: SubState, status: string): { next: SubState; refetch: boolean } {
  if (status === "SUBSCRIBED")
    return { next: { subscribed: true, dropped: false }, refetch: s.subscribed && s.dropped };
  if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED")
    return { next: { ...s, dropped: true }, refetch: false };
  return { next: s, refetch: false };
}

export type VerdictCounts = Record<Decision, number>;

/** Prefer exact server-side 24h counts over counts from the loaded (capped) rows. */
export function withCounts(base: Stats, counts: VerdictCounts | null): Stats {
  if (!counts) return base;
  return { ...base, ...counts, total: counts.allow + counts.ask + counts.block };
}
