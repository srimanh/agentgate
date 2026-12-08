import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const insert = vi.fn();
const slackSpy = vi.hoisted(() => ({
  throwOnce: null as Error | null,
  calls: 0,
}));

vi.mock("@/lib/supabase", () => ({
  serverDb: () => ({
    from: () => ({ insert: (row: unknown) => insert(row) }),
  }),
}));

vi.mock("@/lib/slack", async () => {
  const actual = await vi.importActual<typeof import("@/lib/slack")>("@/lib/slack");
  return {
    ...actual,
    sendAlert: async (...args: Parameters<typeof actual.sendAlert>) => {
      slackSpy.calls += 1;
      if (slackSpy.throwOnce) {
        const err = slackSpy.throwOnce;
        slackSpy.throwOnce = null;
        throw err;
      }
      return actual.sendAlert(...args);
    },
  };
});

import { POST } from "@/app/api/events/route";

const KEY = "test-key-123";
const body = {
  tool: "shell",
  input: "ls",
  sessionId: "s1",
  user: "ravi",
  decision: "allow",
  rule: "default",
  reason: "No rule matched",
  risk: "low",
};

function req(payload: string, key: string | null = KEY) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key !== null) headers["x-agentgate-key"] = key;
  return new Request("http://localhost/api/events", { method: "POST", headers, body: payload });
}

beforeEach(() => {
  vi.stubEnv("AGENTGATE_PROJECT_KEY", KEY);
  vi.stubEnv("AGENTGATE_PROJECT", "acme");
  slackSpy.throwOnce = null;
  slackSpy.calls = 0;
  insert.mockReset();
  insert.mockReturnValue({
    select: () => ({ single: async () => ({ data: { id: "uuid-1" }, error: null }) }),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/events", () => {
  it("201 with id on valid request", async () => {
    const res = await POST(req(JSON.stringify(body)));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "uuid-1" });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ project: "acme", session_id: "s1" }),
    );
  });

  it("defaults project to 'default'", async () => {
    vi.stubEnv("AGENTGATE_PROJECT", "");
    await POST(req(JSON.stringify(body)));
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ project: "default" }));
  });

  it("503 when key not configured", async () => {
    vi.stubEnv("AGENTGATE_PROJECT_KEY", "");
    const res = await POST(req(JSON.stringify(body)));
    expect(res.status).toBe(503);
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([null, "wrong", "test-key-12", ""])("401 on key %p", async (k) => {
    const res = await POST(req(JSON.stringify(body), k));
    expect(res.status).toBe(401);
    expect(insert).not.toHaveBeenCalled();
  });

  it("400 on invalid JSON", async () => {
    const res = await POST(req("{nope"));
    expect(res.status).toBe(400);
  });

  it("400 with error list on missing field", async () => {
    const { tool: _t, ...rest } = body;
    const res = await POST(req(JSON.stringify(rest)));
    expect(res.status).toBe(400);
    const j = await res.json();
    expect(j.errors.join(" ")).toContain("tool");
    expect(insert).not.toHaveBeenCalled();
  });

  it("413 when body exceeds 16KB", async () => {
    const res = await POST(req(JSON.stringify({ ...body, input: "a".repeat(17 * 1024) })));
    expect(res.status).toBe(413);
    expect(insert).not.toHaveBeenCalled();
  });

  it("500 generic message on Supabase error, without leaking details", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    insert.mockReturnValue({
      select: () => ({
        single: async () => ({ data: null, error: { message: "secret-db-detail" } }),
      }),
    });
    const res = await POST(req(JSON.stringify(body)));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret-db-detail");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("500 when serverDb throws (missing Supabase env)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    insert.mockImplementation(() => {
      throw new Error("Missing SUPABASE_URL");
    });
    const res = await POST(req(JSON.stringify(body)));
    expect(res.status).toBe(500);
    expect(slackSpy.calls).toBe(0);
    spy.mockRestore();
  });

  it("SLK-3: sends a red Slack alert after saving a high-risk blocked event", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C12345");
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, ts: "1700.123" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const blockedReq = new Request("https://dashboard.agentgate.dev/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-agentgate-key": KEY,
      },
      body: JSON.stringify({
        ...body,
        tool: "sql",
        input: "DROP TABLE users",
        target: "prod-db",
        decision: "block",
        rule: "sql.destructive",
        reason: "Blocked destructive DROP TABLE on production database",
        risk: "high",
      }),
    });

    const res = await POST(blockedReq);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "uuid-1" });
    expect(slackSpy.calls).toBe(1);
    expect(mockFetch).toHaveBeenCalledOnce();

    const payload = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(payload.attachments[0].color).toBe("#dc2626");
    expect(payload.attachments[0].blocks[4].text.text).toBe(
      "<https://dashboard.agentgate.dev/events/uuid-1|View event in dashboard>",
    );
  });

  it("SLK-3: does not alert for allow or ask events even when risk is high", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C12345");
    vi.stubEnv("SLACK_ALERT_MIN_RISK", "low");
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    for (const decision of ["allow", "ask"] as const) {
      const res = await POST(req(JSON.stringify({ ...body, decision, risk: "high" })));
      expect(res.status).toBe(201);
    }

    expect(slackSpy.calls).toBe(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("SLK-3: respects high-risk-only default and configurable SLACK_ALERT_MIN_RISK", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C12345");
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const mediumRes = await POST(
      req(JSON.stringify({ ...body, decision: "block", risk: "medium" })),
    );
    expect(mediumRes.status).toBe(201);
    expect(slackSpy.calls).toBe(0);

    vi.stubEnv("SLACK_ALERT_MIN_RISK", "medium");
    const mediumEnabledRes = await POST(
      req(JSON.stringify({ ...body, decision: "block", risk: "medium" })),
    );
    expect(mediumEnabledRes.status).toBe(201);
    expect(slackSpy.calls).toBe(1);
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it("SLK-3: returns 201 and logs error if Slack alert fails or throws", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "C12345");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: false, error: "channel_not_found" }),
      }),
    );

    const blockedPayload = JSON.stringify({
      ...body,
      decision: "block",
      risk: "high",
      rule: "sql.destructive",
      input: "DROP TABLE users",
    });

    const resFail = await POST(req(blockedPayload));
    expect(resFail.status).toBe(201);
    expect(await resFail.json()).toEqual({ id: "uuid-1" });
    expect(errSpy).toHaveBeenCalledWith("[api/events] slack alert failed:", "channel_not_found");

    errSpy.mockClear();
    slackSpy.throwOnce = new Error("Unexpected Slack crash");
    const resThrow = await POST(req(blockedPayload));
    expect(resThrow.status).toBe(201);
    expect(await resThrow.json()).toEqual({ id: "uuid-1" });
    expect(errSpy).toHaveBeenCalledWith(
      "[api/events] slack alert failed:",
      "Unexpected Slack crash",
    );
    errSpy.mockRestore();
  });
});
