import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { FeedApproval, FeedEvent } from "@/lib/feed";

const liveState = vi.hoisted(() => ({
  approvals: [] as FeedApproval[],
  events: [] as FeedEvent[],
  status: "live" as "loading" | "live" | "offline" | "error" | "disconnected",
  error: null as string | null,
  approvalConnections: [] as (boolean | undefined)[],
  eventConnections: [] as (boolean | undefined)[],
}));

vi.mock("@/lib/use-live", () => ({
  useApprovals: (connected?: boolean) => ({
    connection: liveState.approvalConnections.push(connected),
    rows: liveState.approvals,
    status: liveState.status,
    error: liveState.error,
    loaded: true,
    lastEventAt: null,
  }),
  useEvents: (connected?: boolean) => ({
    connection: liveState.eventConnections.push(connected),
    rows: liveState.events,
    status: liveState.status,
    error: null,
    loaded: true,
    lastEventAt: null,
  }),
  useVerdictCounts: () => null,
}));

import {
  ApprovalsPanel,
  ApprovalsPanelView,
  formatWaitingTime,
  selectPendingApprovals,
  submitApprovalDecision,
} from "@/components/dashboard/ApprovalsPanel";
import { LiveDashboard } from "@/components/dashboard/LiveDashboard";

const BASE_MS = Date.parse("2026-12-02T10:00:00.000Z");

function makeEvent(id: string, overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    id,
    created_at: new Date(BASE_MS).toISOString(),
    project: "agentgate-repo",
    session_id: "sess-1",
    user: "claude",
    tool: "shell",
    input: "git push --force origin main",
    target: "origin/main",
    decision: "ask",
    rule: "git.force-push",
    reason: "Force push rewrites shared history",
    risk: "high",
    ai_explanation: null,
    ...overrides,
  };
}

function makeApproval(
  id: string,
  eventId: string,
  status: FeedApproval["status"],
  offsetSeconds: number,
): FeedApproval {
  return {
    id,
    event_id: eventId,
    status,
    decided_by: status === "pending" ? null : "sriman",
    decided_at:
      status === "pending" ? null : new Date(BASE_MS + (offsetSeconds + 5) * 1000).toISOString(),
    created_at: new Date(BASE_MS + offsetSeconds * 1000).toISOString(),
  };
}

beforeEach(() => {
  liveState.approvals = [];
  liveState.events = [];
  liveState.status = "live";
  liveState.error = null;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ApprovalsPanel", () => {
  it("displays exact empty state when there are no pending approvals", () => {
    liveState.approvals = [
      makeApproval("a1", "e1", "approved", 0),
      makeApproval("a2", "e2", "denied", 10),
      makeApproval("a3", "e3", "expired", 20),
    ];

    const html = renderToStaticMarkup(<ApprovalsPanel />);
    expect(html).toContain("No pending approvals");
    expect(html).not.toContain("<table");
  });

  it("displays only pending approvals sorted oldest first with matched event metadata", () => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_MS + 62_000);

    const newerEvent = makeEvent("e-new", {
      user: "cursor",
      input: "UPDATE orders SET status = 'void'",
      rule: "sql.update-no-where",
      project: "billing-service",
    });
    const olderEvent = makeEvent("e-old", {
      user: "claude",
      input: "git push --force origin main " + "x".repeat(120),
      rule: "git.force-push",
      project: "core-api",
    });
    const approvedEvent = makeEvent("e-done", {
      user: "codex",
      input: "rm -rf /tmp/build",
      rule: "shell.rm",
      project: "ignored-repo",
    });

    liveState.events = [newerEvent, approvedEvent, olderEvent];
    // Insert newer pending approval first to verify oldest-first sorting.
    liveState.approvals = [
      makeApproval("a-new", "e-new", "pending", 20), // waiting 42s
      makeApproval("a-done", "e-done", "approved", 5),
      makeApproval("a-old", "e-old", "pending", 10), // waiting 52s
      makeApproval("a-exp", "e-done", "expired", 0),
    ];

    const sorted = selectPendingApprovals(liveState.approvals);
    expect(sorted.map((a) => a.id)).toEqual(["a-old", "a-new"]);

    const html = renderToStaticMarkup(<ApprovalsPanel />);
    expect(html).not.toContain("No pending approvals");
    expect(html).toContain('data-approval-id="a-old"');
    expect(html).toContain('data-approval-id="a-new"');
    expect(html).not.toContain('data-approval-id="a-done"');
    expect(html).not.toContain('data-approval-id="a-exp"');
    expect(html).not.toContain("ignored-repo");

    // Oldest approval appears before newer approval in rendered markup.
    expect(html.indexOf('data-approval-id="a-old"')).toBeLessThan(
      html.indexOf('data-approval-id="a-new"'),
    );

    // Displays Agent, truncated Command, Rule, Repository, and Waiting time.
    expect(html).toContain("claude");
    expect(html).toContain("git.force-push");
    expect(html).toContain("core-api");
    expect(html).toContain("waiting 52s");
    expect(html).toContain("cursor");
    expect(html).toContain("sql.update-no-where");
    expect(html).toContain("billing-service");
    expect(html).toContain("waiting 42s");
    expect(html).toContain("…");
  });

  it("calculates elapsed waiting time from created_at and updates every second", () => {
    vi.useFakeTimers();
    const createdAt = new Date(BASE_MS).toISOString();

    expect(formatWaitingTime(createdAt, BASE_MS + 42_000)).toBe("waiting 42s");
    expect(formatWaitingTime(createdAt, BASE_MS + 43_000)).toBe("waiting 43s");
    expect(formatWaitingTime(createdAt, BASE_MS + 60_000)).toBe("waiting 1m");
    expect(formatWaitingTime(createdAt, BASE_MS + 65_000)).toBe("waiting 1m 5s");

    liveState.events = [makeEvent("e1")];
    liveState.approvals = [makeApproval("a1", "e1", "pending", 0)];

    vi.setSystemTime(BASE_MS + 42_000);
    expect(renderToStaticMarkup(<ApprovalsPanel />)).toContain("waiting 42s");

    vi.advanceTimersByTime(1000);
    expect(renderToStaticMarkup(<ApprovalsPanel />)).toContain("waiting 43s");
  });

  it("renders enabled Approve and Deny buttons without stale Read-only or Sign-in coming soon text", () => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_MS + 10_000);

    liveState.events = [makeEvent("e1")];
    liveState.approvals = [makeApproval("a1", "e1", "pending", 0)];

    const html = renderToStaticMarkup(<ApprovalsPanel />);
    const buttons = html.match(/<button\b[^>]*>.*?<\/button>/g) ?? [];
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain("Approve");
    expect(buttons[1]).toContain("Deny");
    for (const btn of buttons) {
      expect(btn).not.toMatch(/\sdisabled(?:=|>|\s)/);
      expect(btn).toContain('aria-busy="false"');
    }
    expect(html).not.toContain("Read-only");
    expect(html).not.toContain("Sign-in coming soon");
  });

  it("disables both buttons while a decision request is in progress and displays request errors", () => {
    const approval = makeApproval("a1", "e1", "pending", 0);
    const eventById = new Map([["e1", makeEvent("e1")]]);

    const html = renderToStaticMarkup(
      <ApprovalsPanelView
        pending={[approval]}
        eventById={eventById}
        nowMs={BASE_MS + 15_000}
        pendingIds={{ a1: true }}
        error="Approval already decided"
        onDecide={() => {}}
      />,
    );

    const buttons = html.match(/<button\b[^>]*>.*?<\/button>/g) ?? [];
    expect(buttons).toHaveLength(2);
    for (const btn of buttons) {
      expect(btn).toMatch(/\sdisabled=""/);
      expect(btn).toContain('aria-busy="true"');
    }
    expect(html).toContain('role="alert"');
    expect(html).toContain("Approval already decided");
  });

  it("submits approve and deny POST requests and surfaces useful errors on failure", async () => {
    const approveFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    const approveRes = await submitApprovalDecision(
      "a-123",
      "approve",
      approveFetch as unknown as typeof fetch,
    );
    expect(approveRes).toEqual({ ok: true });
    expect(approveFetch).toHaveBeenCalledWith("/api/approvals/a-123/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
      signal: expect.any(AbortSignal),
    });

    const denyFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: "Approval has expired" }),
    });
    const denyRes = await submitApprovalDecision(
      "a-123",
      "deny",
      denyFetch as unknown as typeof fetch,
    );
    expect(denyRes).toEqual({ ok: false, error: "Approval has expired" });

    const unauthFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: "Unauthorized" }),
    });
    expect(
      await submitApprovalDecision("a-123", "approve", unauthFetch as unknown as typeof fetch),
    ).toEqual({ ok: false, error: "Session expired. Please sign in again." });

    const networkFetch = vi.fn().mockRejectedValue(new Error("connection reset"));
    expect(
      await submitApprovalDecision("a-123", "deny", networkFetch as unknown as typeof fetch),
    ).toEqual({ ok: false, error: "Network error while trying to deny approval." });
  });

  it("rejects redirected, malformed and negative success responses", async () => {
    for (const response of [
      { ok: true, redirected: true, json: async () => ({ ok: true }) },
      { ok: true, json: async () => ({ ok: false }) },
      {
        ok: true,
        json: async () => {
          throw new Error("HTML login page");
        },
      },
    ]) {
      const fetchFn = vi.fn().mockResolvedValue(response);
      expect(await submitApprovalDecision("a1", "approve", fetchFn)).toEqual({
        ok: false,
        error: "Unexpected decision response. Refresh before trying again.",
      });
    }
  });

  it("bounds decision requests to ten seconds", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetchFn = vi.fn().mockRejectedValue(new DOMException("Timed out", "TimeoutError"));
    expect(await submitApprovalDecision("a1", "approve", fetchFn)).toEqual({
      ok: false,
      error: "Network error while trying to approve approval.",
    });
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetchFn.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("preserves authenticated read connection controls and supplied events", () => {
    liveState.approvalConnections = [];
    liveState.eventConnections = [];
    liveState.approvals = [makeApproval("a1", "e1", "pending", 0)];
    const html = renderToStaticMarkup(
      <ApprovalsPanel
        connected={false}
        events={[makeEvent("e1", { project: "supplied-project" })]}
      />,
    );
    expect(liveState.approvalConnections).toEqual([false]);
    expect(liveState.eventConnections).toEqual([false]);
    expect(html).toContain("supplied-project");
  });

  it('renders inside LiveDashboard data-slot="approvals-panel"', () => {
    liveState.events = [makeEvent("e1")];
    liveState.approvals = [makeApproval("a1", "e1", "pending", 0)];

    const html = renderToStaticMarkup(<LiveDashboard />);
    expect(html).toContain(
      '<div data-slot="approvals-panel"><section aria-labelledby="pending-approvals"',
    );
    const slotSection = html.slice(
      html.indexOf('<div data-slot="approvals-panel">'),
      html.indexOf('<section aria-labelledby="feed"'),
    );
    expect(slotSection).toContain("Pending approvals");
    expect(slotSection).not.toContain("Read-only · Review in Slack");
    expect(html).toContain("Policy verdicts · Last 24 hours");
    expect(html).toContain(">Policy verdict</th>");
    expect(html).toContain(
      "Policy verdict is the initial decision. Open an ASK event to see its approval outcome.",
    );
    expect(slotSection).not.toContain("Sign-in coming soon");
    expect(slotSection).not.toContain("Read-only");
  });
});
