import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  eventsInsert: vi.fn(),
  eventsDelete: vi.fn(),
  approvalsInsert: vi.fn(),
  approvalsSelect: vi.fn(),
  approvalsUpdate: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  serverDb: () => ({
    from: (table: string) => {
      if (table === "events") {
        return {
          insert: (row: unknown) => state.eventsInsert(row),
          delete: () => state.eventsDelete(),
        };
      }
      if (table === "approvals") {
        return {
          insert: (row: unknown) => state.approvalsInsert(row),
          select: (cols: string) => state.approvalsSelect(cols),
          update: (patch: unknown) => state.approvalsUpdate(patch),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { GET } from "@/app/api/approvals/[id]/route";
import { POST } from "@/app/api/approvals/route";
import { decideApproval, handleCreateApproval, handleGetApproval } from "@/lib/approvals";

const KEY = "synthetic-project-key-123";
const EVENT_UUID = "11111111-1111-4111-8111-111111111111";
const APPROVAL_UUID = "22222222-2222-4222-8222-222222222222";
const CREATED_AT = "2026-12-02T10:00:00.000Z";
const CREATED_MS = Date.parse(CREATED_AT);

const validBody = {
  project: "client-supplied-ignored",
  sessionId: "sess-1",
  user: "ravi",
  tool: "sql",
  input: "ALTER TABLE users ADD COLUMN x int",
  target: "prod-db",
  decision: "ask",
  rule: "prod.approval",
  reason: 'Write to production target "prod-db"',
  risk: "medium",
};

function postReq(payload: string, key: string | null = KEY) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key !== null) headers["x-agentgate-key"] = key;
  return new Request("http://localhost/api/approvals", { method: "POST", headers, body: payload });
}

function getReq(id = APPROVAL_UUID, key: string | null = KEY) {
  const headers: Record<string, string> = {};
  if (key !== null) headers["x-agentgate-key"] = key;
  return new Request(`http://localhost/api/approvals/${id}`, { method: "GET", headers });
}

function mockSelectChain(result: { data: unknown; error: { message: string } | null }) {
  const filters: Record<string, unknown> = {};
  const chain = {
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return chain;
    },
    maybeSingle: async () => result,
    filters,
  };
  return chain;
}

function mockUpdateChain(result: { data: unknown; error: { message: string } | null }) {
  const filters: Record<string, unknown> = {};
  const gtFilters: Record<string, unknown> = {};
  const chain = {
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return chain;
    },
    gt: (col: string, val: unknown) => {
      gtFilters[col] = val;
      return chain;
    },
    select: () => ({
      maybeSingle: async () => result,
    }),
    filters,
    gtFilters,
  };
  return chain;
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("AGENTGATE_PROJECT_KEY", KEY);
  vi.stubEnv("AGENTGATE_PROJECT", "acme");
  vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "");
  vi.stubEnv("SLACK_BOT_TOKEN", "");
  vi.stubEnv("SLACK_CHANNEL_ID", "");

  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

  state.eventsInsert.mockReset();
  state.eventsDelete.mockReset();
  state.approvalsInsert.mockReset();
  state.approvalsSelect.mockReset();
  state.approvalsUpdate.mockReset();

  state.eventsInsert.mockReturnValue({
    select: () => ({
      single: async () => ({ data: { id: EVENT_UUID }, error: null }),
    }),
  });
  state.approvalsInsert.mockReturnValue({
    select: () => ({
      single: async () => ({
        data: { id: APPROVAL_UUID, status: "pending", created_at: CREATED_AT },
        error: null,
      }),
    }),
  });
});

afterEach(() => {
  warnSpy.mockRestore();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/approvals", () => {
  it("1-4. creates event + pending approval and computes expiresAt from created_at", async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    const res = await handleCreateApproval(postReq(JSON.stringify(validBody)), { notify });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      eventId: EVENT_UUID,
      status: "pending",
      expiresAt: new Date(CREATED_MS + 120 * 1000).toISOString(),
    });
    expect(state.eventsInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        project: "acme",
        session_id: "sess-1",
        decision: "ask",
      }),
    );
    expect(state.approvalsInsert).toHaveBeenCalledWith({
      event_id: EVENT_UUID,
      status: "pending",
    });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ project: "acme" }),
      APPROVAL_UUID,
    );
  });

  it("route POST works with unconfigured Slack seam and computes configured timeout", async () => {
    vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "45");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await POST(postReq(JSON.stringify(validBody)));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.expiresAt).toBe(new Date(CREATED_MS + 45 * 1000).toISOString());
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("Slack unconfigured"));
  });

  it("5-6. returns 401 on missing or invalid API key without DB access", async () => {
    for (const badKey of [null, "", "wrong-key", KEY.slice(0, -1)]) {
      const res = await POST(postReq(JSON.stringify(validBody), badKey));
      expect(res.status).toBe(401);
      expect(state.eventsInsert).not.toHaveBeenCalled();
      expect(state.approvalsInsert).not.toHaveBeenCalled();
    }
  });

  it("7. returns 503 when server project key is unconfigured", async () => {
    vi.stubEnv("AGENTGATE_PROJECT_KEY", "");
    const res = await POST(postReq(JSON.stringify(validBody)));
    expect(res.status).toBe(503);
    expect(state.eventsInsert).not.toHaveBeenCalled();
  });

  it("8. returns 400 on malformed JSON", async () => {
    const res = await POST(postReq("{invalid"));
    expect(res.status).toBe(400);
    expect(state.eventsInsert).not.toHaveBeenCalled();
  });

  it("9. returns 400 with field error on missing required fields", async () => {
    const { rule: _r, ...rest } = validBody;
    const res = await POST(postReq(JSON.stringify(rest)));
    expect(res.status).toBe(400);
    const j = await res.json();
    expect(j.errors.join(" ")).toContain("rule");
    expect(state.eventsInsert).not.toHaveBeenCalled();
  });

  it("10. returns 400 on invalid tool or risk", async () => {
    const badTool = await POST(postReq(JSON.stringify({ ...validBody, tool: "bash" })));
    const badRisk = await POST(postReq(JSON.stringify({ ...validBody, risk: "critical" })));
    expect(badTool.status).toBe(400);
    expect(badRisk.status).toBe(400);
    expect(state.eventsInsert).not.toHaveBeenCalled();
  });

  it("11. rejects non-ask decisions (allow, block) without DB writes", async () => {
    for (const decision of ["allow", "block"]) {
      const res = await POST(postReq(JSON.stringify({ ...validBody, decision })));
      expect(res.status).toBe(400);
      const j = await res.json();
      expect(j.errors.join(" ")).toContain("ask");
      expect(state.eventsInsert).not.toHaveBeenCalled();
    }
  });

  it("12. returns 413 on oversized body (> 16 KB)", async () => {
    const res = await POST(postReq(JSON.stringify({ ...validBody, input: "x".repeat(17 * 1024) })));
    expect(res.status).toBe(413);
    expect(state.eventsInsert).not.toHaveBeenCalled();
  });

  it("13. ignores client-supplied project, id, eventId, status, decidedBy, decidedAt", async () => {
    const untrusted = {
      ...validBody,
      project: "attacker-project",
      id: "99999999-9999-4999-8999-999999999999",
      eventId: "88888888-8888-4888-8888-888888888888",
      status: "approved",
      decidedBy: "attacker",
      decidedAt: "2026-01-01T00:00:00.000Z",
    };
    const res = await handleCreateApproval(postReq(JSON.stringify(untrusted)), {
      notify: async () => {},
    });
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.id).toBe(APPROVAL_UUID);
    expect(json.eventId).toBe(EVENT_UUID);
    expect(json.status).toBe("pending");
    expect(state.eventsInsert).toHaveBeenCalledWith(expect.objectContaining({ project: "acme" }));
    expect(state.eventsInsert.mock.calls[0][0]).not.toHaveProperty("id");
    expect(state.approvalsInsert).toHaveBeenCalledWith({
      event_id: EVENT_UUID,
      status: "pending",
    });
  });

  it("14. returns sanitized 500 when event insert fails", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.eventsInsert.mockReturnValue({
      select: () => ({
        single: async () => ({ data: null, error: { message: "secret-pg-host-10.0.0.5" } }),
      }),
    });
    const res = await POST(postReq(JSON.stringify(validBody)));
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).not.toContain("secret-pg-host");
    expect(state.approvalsInsert).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("15-16. preserves audit event row and returns sanitized 500 when approval insert fails", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.approvalsInsert.mockReturnValue({
      select: () => ({
        single: async () => ({ data: null, error: { message: "sensitive-constraint-detail" } }),
      }),
    });
    const res = await POST(postReq(JSON.stringify(validBody)));
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).not.toContain("sensitive-constraint-detail");
    // Event audit row must be preserved when downstream approval creation fails or is uncertain.
    expect(state.eventsDelete).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("17-18. returns 502 with retained approval ID when Slack notification fails", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const notify = vi.fn().mockRejectedValue(new Error("slack_api_down: channel_not_found"));
    const res = await handleCreateApproval(postReq(JSON.stringify(validBody)), { notify });
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json).toEqual({
      error: "failed to notify slack",
      id: APPROVAL_UUID,
      eventId: EVENT_UUID,
      status: "pending",
      expiresAt: new Date(CREATED_MS + 120 * 1000).toISOString(),
    });
    expect(JSON.stringify(json)).not.toContain("channel_not_found");
    expect(notify).toHaveBeenCalledTimes(1);
    errSpy.mockRestore();
  });

  it("1-S. notifies Slack via defaultNotifyApproval and returns 201 on ok:true", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-synthetic-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C123456");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, ts: "1234567890.123456" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await POST(postReq(JSON.stringify(validBody)));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      eventId: EVENT_UUID,
      status: "pending",
      expiresAt: new Date(CREATED_MS + 120 * 1000).toISOString(),
    });
    expect(state.eventsInsert).toHaveBeenCalledTimes(1);
    expect(state.approvalsInsert).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://slack.com/api/chat.postMessage");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer xoxb-synthetic-token");

    const payload = JSON.parse(init.body as string) as {
      channel: string;
      blocks: Array<{ type: string; elements?: Array<{ action_id: string; value: string }> }>;
    };
    expect(payload.channel).toBe("C123456");
    const actionsBlock = payload.blocks.find((b) => b.type === "actions");
    expect(actionsBlock?.elements).toEqual([
      expect.objectContaining({ action_id: "approve", value: APPROVAL_UUID }),
      expect.objectContaining({ action_id: "deny", value: APPROVAL_UUID }),
    ]);
  });

  it("2-S. returns 502 with retained pending approval when Slack returns ok:false without leaking credentials", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-synthetic-secret-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C123456");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, error: "channel_not_found" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await POST(postReq(JSON.stringify(validBody)));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json).toEqual({
      error: "failed to notify slack",
      id: APPROVAL_UUID,
      eventId: EVENT_UUID,
      status: "pending",
      expiresAt: new Date(CREATED_MS + 120 * 1000).toISOString(),
    });
    const serialized = JSON.stringify(json);
    expect(serialized).not.toContain("channel_not_found");
    expect(serialized).not.toContain("xoxb-synthetic-secret-token");
    expect(state.eventsInsert).toHaveBeenCalledTimes(1);
    expect(state.approvalsInsert).toHaveBeenCalledTimes(1);
    expect(state.eventsDelete).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Retained approval ID from the 502 body remains pollable via GET /api/approvals/:id.
    state.approvalsSelect.mockReturnValueOnce(
      mockSelectChain({
        data: {
          id: APPROVAL_UUID,
          status: "pending",
          decided_by: null,
          decided_at: null,
          created_at: CREATED_AT,
          events: { project: "acme" },
        },
        error: null,
      }),
    );
    const pollRes = await handleGetApproval(getReq(json.id), json.id, {
      now: () => CREATED_MS + 1000,
    });
    expect(pollRes.status).toBe(200);
    expect(await pollRes.json()).toEqual({
      id: APPROVAL_UUID,
      status: "pending",
      decidedBy: null,
      decidedAt: null,
    });
    errSpy.mockRestore();
  });

  it.each([
    ["both missing", "", ""],
    ["token missing", "", "C123456"],
    ["channel missing", "xoxb-synthetic-token", ""],
  ])(
    "3-S. skips Slack fetch cleanly with warning and returns 201 when %s",
    async (_label, token, channel) => {
      vi.stubEnv("SLACK_BOT_TOKEN", token);
      vi.stubEnv("SLACK_CHANNEL_ID", channel);

      const mockFetch = vi.fn();
      vi.stubGlobal("fetch", mockFetch);

      const res = await POST(postReq(JSON.stringify(validBody)));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.id).toBe(APPROVAL_UUID);
      expect(json.status).toBe("pending");
      expect(mockFetch).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(APPROVAL_UUID));
    },
  );

  it("4-S. handles Slack network rejection and errorless ok:false with 502 while skipping Slack on auth/DB failures", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-synthetic-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C123456");

    // Network rejection -> 502 with retained approval.
    const rejectFetch = vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED"));
    vi.stubGlobal("fetch", rejectFetch);
    const netRes = await POST(postReq(JSON.stringify(validBody)));
    expect(netRes.status).toBe(502);
    expect(await netRes.json()).toMatchObject({
      error: "failed to notify slack",
      id: APPROVAL_UUID,
      status: "pending",
    });
    expect(rejectFetch).toHaveBeenCalledTimes(1);

    // Slack ok:false without error field -> fallback message, 502 with retained approval.
    const noErrFetch = vi.fn().mockResolvedValue({
      ok: false,
      statusText: "",
      json: async () => ({ ok: false }),
    });
    vi.stubGlobal("fetch", noErrFetch);
    const noErrRes = await POST(postReq(JSON.stringify(validBody)));
    expect(noErrRes.status).toBe(502);
    expect(await noErrRes.json()).toMatchObject({
      error: "failed to notify slack",
      id: APPROVAL_UUID,
      status: "pending",
    });
    expect(noErrFetch).toHaveBeenCalledTimes(1);

    // Auth failure and DB failure -> zero Slack calls.
    noErrFetch.mockClear();
    const authRes = await POST(postReq(JSON.stringify(validBody), "wrong-key"));
    expect(authRes.status).toBe(401);
    expect(noErrFetch).not.toHaveBeenCalled();

    state.approvalsInsert.mockReturnValueOnce({
      select: () => ({
        single: async () => ({ data: null, error: { message: "db write error" } }),
      }),
    });
    const dbErrRes = await POST(postReq(JSON.stringify(validBody)));
    expect(dbErrRes.status).toBe(500);
    expect(noErrFetch).not.toHaveBeenCalled();

    errSpy.mockRestore();
  });

  it("19. duplicate POST requests create separate event and approval records (no atomic idempotency)", async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    state.eventsInsert
      .mockReturnValueOnce({
        select: () => ({ single: async () => ({ data: { id: "e-1" }, error: null }) }),
      })
      .mockReturnValueOnce({
        select: () => ({ single: async () => ({ data: { id: "e-2" }, error: null }) }),
      });
    state.approvalsInsert
      .mockReturnValueOnce({
        select: () => ({
          single: async () => ({
            data: { id: "a-1", status: "pending", created_at: CREATED_AT },
            error: null,
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          single: async () => ({
            data: { id: "a-2", status: "pending", created_at: CREATED_AT },
            error: null,
          }),
        }),
      });

    const first = await handleCreateApproval(postReq(JSON.stringify(validBody)), { notify });
    const second = await handleCreateApproval(postReq(JSON.stringify(validBody)), { notify });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect((await first.json()).id).toBe("a-1");
    expect((await second.json()).id).toBe("a-2");
    expect(state.eventsInsert).toHaveBeenCalledTimes(2);
    expect(state.approvalsInsert).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it.each(["0", "-5", "abc", "1.5", "86401"])(
    "rejects invalid AGENTGATE_APPROVAL_TIMEOUT_SECONDS=%p cleanly",
    async (badTimeout) => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", badTimeout);
      const res = await POST(postReq(JSON.stringify(validBody)));
      expect(res.status).toBe(500);
      expect(state.eventsInsert).not.toHaveBeenCalled();
      errSpy.mockRestore();
    },
  );
});

describe("GET /api/approvals/:id", () => {
  it("1. returns pending approval before deadline without updating", async () => {
    const chain = mockSelectChain({
      data: {
        id: APPROVAL_UUID,
        status: "pending",
        decided_by: null,
        decided_at: null,
        created_at: CREATED_AT,
        events: { project: "acme" },
      },
      error: null,
    });
    state.approvalsSelect.mockReturnValue(chain);

    const res = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 60_000,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      status: "pending",
      decidedBy: null,
      decidedAt: null,
    });
    expect(chain.filters).toEqual({ id: APPROVAL_UUID, "events.project": "acme" });
    expect(state.approvalsUpdate).not.toHaveBeenCalled();
  });

  it("2. returns approved approval without altering status even past timeout", async () => {
    const chain = mockSelectChain({
      data: {
        id: APPROVAL_UUID,
        status: "approved",
        decided_by: "priya",
        decided_at: "2026-12-02T10:00:30.000Z",
        created_at: CREATED_AT,
        events: { project: "acme" },
      },
      error: null,
    });
    state.approvalsSelect.mockReturnValue(chain);

    const res = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 500_000,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      status: "approved",
      decidedBy: "priya",
      decidedAt: "2026-12-02T10:00:30.000Z",
    });
    expect(state.approvalsUpdate).not.toHaveBeenCalled();
  });

  it("3. returns denied approval cleanly", async () => {
    state.approvalsSelect.mockReturnValue(
      mockSelectChain({
        data: {
          id: APPROVAL_UUID,
          status: "denied",
          decided_by: "sriman",
          decided_at: "2026-12-02T10:00:40.000Z",
          created_at: CREATED_AT,
          events: { project: "acme" },
        },
        error: null,
      }),
    );

    const res = await GET(getReq(), { params: Promise.resolve({ id: APPROVAL_UUID }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      status: "denied",
      decidedBy: "sriman",
      decidedAt: "2026-12-02T10:00:40.000Z",
    });
  });

  it("4. returns already expired approval without repeating update", async () => {
    state.approvalsSelect.mockReturnValue(
      mockSelectChain({
        data: {
          id: APPROVAL_UUID,
          status: "expired",
          decided_by: null,
          decided_at: null,
          created_at: CREATED_AT,
          events: { project: "acme" },
        },
        error: null,
      }),
    );

    const res = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 200_000,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      status: "expired",
      decidedBy: null,
      decidedAt: null,
    });
    expect(state.approvalsUpdate).not.toHaveBeenCalled();
  });

  it("5-7. enforces deadline boundary (1ms before pending, at/after deadline expired)", async () => {
    const pendingRow = {
      id: APPROVAL_UUID,
      status: "pending",
      decided_by: null,
      decided_at: null,
      created_at: CREATED_AT,
      events: { project: "acme" },
    };

    // 1ms before 120s deadline -> stays pending.
    state.approvalsSelect.mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }));
    const before = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 119_999,
    });
    expect((await before.json()).status).toBe("pending");
    expect(state.approvalsUpdate).not.toHaveBeenCalled();

    // Exactly at 120s deadline -> conditional update to expired.
    state.approvalsSelect.mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }));
    const atChain = mockUpdateChain({
      data: { id: APPROVAL_UUID, status: "expired", decided_by: null, decided_at: null },
      error: null,
    });
    state.approvalsUpdate.mockReturnValueOnce(atChain);
    const atDeadline = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 120_000,
    });
    expect((await atDeadline.json()).status).toBe("expired");
    expect(state.approvalsUpdate).toHaveBeenCalledWith({ status: "expired" });
    expect(atChain.filters).toEqual({ id: APPROVAL_UUID, status: "pending" });

    // Custom timeout (30s) well after deadline -> expired.
    vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "30");
    state.approvalsSelect.mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }));
    const afterChain = mockUpdateChain({
      data: { id: APPROVAL_UUID, status: "expired", decided_by: null, decided_at: null },
      error: null,
    });
    state.approvalsUpdate.mockReturnValueOnce(afterChain);
    const afterDeadline = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 35_000,
    });
    expect((await afterDeadline.json()).status).toBe("expired");
  });

  it("8. concurrent approval wins expiration race and is never overwritten", async () => {
    state.approvalsSelect
      .mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: APPROVAL_UUID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      )
      .mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: APPROVAL_UUID,
            status: "approved",
            decided_by: "priya",
            decided_at: "2026-12-02T10:02:00.000Z",
            events: { project: "acme" },
          },
          error: null,
        }),
      );
    // Conditional WHERE status='pending' matched 0 rows because SLK-2 approved concurrently.
    state.approvalsUpdate.mockReturnValueOnce(mockUpdateChain({ data: null, error: null }));

    const res = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 125_000,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      status: "approved",
      decidedBy: "priya",
      decidedAt: "2026-12-02T10:02:00.000Z",
    });
  });

  it("9. concurrent denial wins expiration race and is never overwritten", async () => {
    state.approvalsSelect
      .mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: APPROVAL_UUID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      )
      .mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: APPROVAL_UUID,
            status: "denied",
            decided_by: "sriman",
            decided_at: "2026-12-02T10:02:00.000Z",
            events: { project: "acme" },
          },
          error: null,
        }),
      );
    state.approvalsUpdate.mockReturnValueOnce(mockUpdateChain({ data: null, error: null }));

    const res = await handleGetApproval(getReq(), APPROVAL_UUID, {
      now: () => CREATED_MS + 125_000,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: APPROVAL_UUID,
      status: "denied",
      decidedBy: "sriman",
      decidedAt: "2026-12-02T10:02:00.000Z",
    });
  });

  it("10. returns 400 with no-store on invalid UUID without hitting DB", async () => {
    const res = await GET(getReq("not-a-uuid"), { params: Promise.resolve({ id: "not-a-uuid" }) });
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(state.approvalsSelect).not.toHaveBeenCalled();
  });

  it("11. enforces 401 and 503 with no-store before DB access", async () => {
    const unauth = await GET(getReq(APPROVAL_UUID, "bad-key"), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toBe("no-store");

    vi.stubEnv("AGENTGATE_PROJECT_KEY", "");
    const unconf = await GET(getReq(APPROVAL_UUID, KEY), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(unconf.status).toBe(503);
    expect(unconf.headers.get("cache-control")).toBe("no-store");
    expect(state.approvalsSelect).not.toHaveBeenCalled();
  });

  it("12-13. returns 404 for nonexistent or cross-project approvals", async () => {
    const chain = mockSelectChain({ data: null, error: null });
    state.approvalsSelect.mockReturnValue(chain);

    const res = await GET(getReq(), { params: Promise.resolve({ id: APPROVAL_UUID }) });
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(chain.filters["events.project"]).toBe("acme");
  });

  it("14-16. returns sanitized 500 with no-store on database errors", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.approvalsSelect.mockReturnValueOnce(
      mockSelectChain({ data: null, error: { message: "secret-internal-sql-error" } }),
    );
    const res = await GET(getReq(), { params: Promise.resolve({ id: APPROVAL_UUID }) });
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toContain("secret-internal-sql-error");
    errSpy.mockRestore();
  });
});

describe("decideApproval (shared decision logic)", () => {
  const pendingRow = {
    id: APPROVAL_UUID,
    status: "pending",
    decided_by: null,
    decided_at: null,
    created_at: CREATED_AT,
    events: { project: "acme" },
  };

  it("approves a pending non-expired approval with conditional status + deadline cutoff", async () => {
    const nowMs = CREATED_MS + 30_000;
    const selectChain = mockSelectChain({ data: pendingRow, error: null });
    const updateChain = mockUpdateChain({
      data: {
        id: APPROVAL_UUID,
        status: "approved",
        decided_by: "priya",
        decided_at: new Date(nowMs).toISOString(),
      },
      error: null,
    });
    state.approvalsSelect.mockReturnValueOnce(selectChain);
    state.approvalsUpdate.mockReturnValueOnce(updateChain);

    const res = await decideApproval(APPROVAL_UUID, "approve", "priya", { now: () => nowMs });
    expect(res).toEqual({
      ok: true,
      approval: {
        id: APPROVAL_UUID,
        status: "approved",
        decided_by: "priya",
        decided_at: new Date(nowMs).toISOString(),
      },
    });
    expect(selectChain.filters).toEqual({ id: APPROVAL_UUID, "events.project": "acme" });
    expect(state.approvalsUpdate).toHaveBeenCalledWith({
      status: "approved",
      decided_by: "priya",
      decided_at: new Date(nowMs).toISOString(),
    });
    expect(updateChain.filters).toEqual({ id: APPROVAL_UUID, status: "pending" });
    expect(updateChain.gtFilters).toEqual({
      created_at: new Date(nowMs - 120_000).toISOString(),
    });
  });

  it("denies a pending non-expired approval", async () => {
    const nowMs = CREATED_MS + 45_000;
    state.approvalsSelect.mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }));
    state.approvalsUpdate.mockReturnValueOnce(
      mockUpdateChain({
        data: {
          id: APPROVAL_UUID,
          status: "denied",
          decided_by: "sriman",
          decided_at: new Date(nowMs).toISOString(),
        },
        error: null,
      }),
    );

    const res = await decideApproval(APPROVAL_UUID, "deny", "sriman", { now: () => nowMs });
    expect(res).toEqual({
      ok: true,
      approval: {
        id: APPROVAL_UUID,
        status: "denied",
        decided_by: "sriman",
        decided_at: new Date(nowMs).toISOString(),
      },
    });
    expect(state.approvalsUpdate).toHaveBeenCalledWith({
      status: "denied",
      decided_by: "sriman",
      decided_at: new Date(nowMs).toISOString(),
    });
  });

  it.each(["approved", "denied"] as const)(
    "returns already_decided conflict with existing record when status is %s without updating",
    async (status) => {
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            ...pendingRow,
            status,
            decided_by: "priya",
            decided_at: CREATED_AT,
          },
          error: null,
        }),
      );

      const res = await decideApproval(APPROVAL_UUID, "approve", "sriman", {
        now: () => CREATED_MS + 10_000,
      });
      expect(res).toEqual({
        ok: false,
        reason: "already_decided",
        approval: {
          id: APPROVAL_UUID,
          status,
          decided_by: "priya",
          decided_at: CREATED_AT,
        },
      });
      expect(state.approvalsUpdate).not.toHaveBeenCalled();
    },
  );

  it("returns expired conflict with record when approval is past timeout and marks pending -> expired", async () => {
    vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "60");
    const expiredNowMs = CREATED_MS + 60_000;
    const expireChain = mockUpdateChain({
      data: { id: APPROVAL_UUID, status: "expired", decided_by: null, decided_at: null },
      error: null,
    });
    state.approvalsSelect.mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }));
    state.approvalsUpdate.mockReturnValueOnce(expireChain);

    const res = await decideApproval(APPROVAL_UUID, "approve", "priya", {
      now: () => expiredNowMs,
    });
    expect(res).toEqual({
      ok: false,
      reason: "expired",
      approval: {
        id: APPROVAL_UUID,
        status: "expired",
        decided_by: null,
        decided_at: null,
      },
    });
    expect(state.approvalsUpdate).toHaveBeenCalledTimes(1);
    expect(state.approvalsUpdate).toHaveBeenCalledWith({ status: "expired" });
    expect(expireChain.filters).toEqual({ id: APPROVAL_UUID, status: "pending" });
  });

  it("prevents concurrent decisions from both succeeding and fetches latest record for loser", async () => {
    const nowMs = CREATED_MS + 20_000;
    const decidedAt = new Date(nowMs).toISOString();
    state.approvalsSelect
      .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
      .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
      .mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: APPROVAL_UUID,
            status: "approved",
            decided_by: "priya",
            decided_at: decidedAt,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );

    state.approvalsUpdate
      .mockReturnValueOnce(
        mockUpdateChain({
          data: {
            id: APPROVAL_UUID,
            status: "approved",
            decided_by: "priya",
            decided_at: decidedAt,
          },
          error: null,
        }),
      )
      .mockReturnValueOnce(mockUpdateChain({ data: null, error: null }));

    const [first, second] = await Promise.all([
      decideApproval(APPROVAL_UUID, "approve", "priya", { now: () => nowMs }),
      decideApproval(APPROVAL_UUID, "deny", "sriman", { now: () => nowMs }),
    ]);

    expect(first.ok).toBe(true);
    expect(second).toEqual({
      ok: false,
      reason: "already_decided",
      approval: {
        id: APPROVAL_UUID,
        status: "approved",
        decided_by: "priya",
        decided_at: decidedAt,
      },
    });
  });

  it("enforces project scoping and returns not_found for cross-project approvals", async () => {
    vi.stubEnv("AGENTGATE_PROJECT", "project-a");
    const selectChain = mockSelectChain({ data: null, error: null });
    state.approvalsSelect.mockReturnValueOnce(selectChain);

    const res = await decideApproval(APPROVAL_UUID, "approve", "priya", {
      now: () => CREATED_MS + 10_000,
    });
    expect(res).toEqual({ ok: false, reason: "not_found" });
    expect(selectChain.filters).toEqual({
      id: APPROVAL_UUID,
      "events.project": "project-a",
    });
    expect(state.approvalsUpdate).not.toHaveBeenCalled();
  });

  it("rejects invalid UUID and unsupported actions before touching the database", async () => {
    const badId = await decideApproval("not-a-uuid", "approve", "priya");
    const badAction = await decideApproval(APPROVAL_UUID, "escalate" as "approve", "priya");
    expect(badId).toEqual({ ok: false, reason: "invalid_id" });
    expect(badAction).toEqual({ ok: false, reason: "invalid_action" });
    expect(state.approvalsSelect).not.toHaveBeenCalled();
    expect(state.approvalsUpdate).not.toHaveBeenCalled();
  });
});
