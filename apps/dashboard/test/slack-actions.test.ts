import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  after: vi.fn<(task: () => Promise<void>) => void>(),
  approvalsSelect: vi.fn(),
  approvalsUpdate: vi.fn(),
  serverDbError: null as Error | null,
}));

vi.mock("@/lib/supabase", () => ({
  serverDb: () => {
    if (state.serverDbError) throw state.serverDbError;
    return {
      from: (table: string) => {
        if (table === "approvals") {
          return {
            select: (cols: string) => state.approvalsSelect(cols),
            update: (patch: unknown) => state.approvalsUpdate(patch),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };
  },
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: state.after,
}));

import { POST } from "@/app/api/slack/actions/route";
import {
  handleSlackAction as handleWithScheduler,
  SLACK_REPLACEMENT_TIMEOUT_MS,
  validateSlackResponseUrl,
  type SlackActionDeps,
} from "@/lib/slack-actions";

const SIGNING_SECRET = "synthetic-slack-signing-secret-123";
const FAKE_APPROVAL_ID = "00000000-0000-0000-0000-000000000000";
const CREATED_AT = "2026-12-02T10:00:00.000Z";
const CREATED_MS = Date.parse(CREATED_AT);
const WITHIN_WINDOW_MS = CREATED_MS + 30_000;
const WITHIN_WINDOW_TS = Math.floor(WITHIN_WINDOW_MS / 1000);

function signBody(rawBody: string, timestamp: string, secret = SIGNING_SECRET): string {
  return (
    "v0=" + createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`, "utf8").digest("hex")
  );
}

function makeSlackBody(payloadObj: unknown): string {
  return new URLSearchParams({ payload: JSON.stringify(payloadObj) }).toString();
}

function makeBlockActionPayload(overrides: Record<string, unknown> = {}) {
  return {
    type: "block_actions",
    user: { id: "U123456", name: "priya" },
    actions: [{ action_id: "approve", value: FAKE_APPROVAL_ID }],
    ...overrides,
  };
}

function makeSignedRequest(
  rawBody: string,
  options: {
    timestamp?: string | null;
    signature?: string | null;
    secret?: string;
    contentType?: string;
  } = {},
): Request {
  const timestamp = options.timestamp === undefined ? String(WITHIN_WINDOW_TS) : options.timestamp;
  const signature =
    options.signature === undefined && timestamp !== null
      ? signBody(rawBody, timestamp, options.secret ?? SIGNING_SECRET)
      : options.signature;

  const headers: Record<string, string> = {
    "content-type": options.contentType ?? "application/x-www-form-urlencoded",
  };
  if (timestamp !== null) headers["x-slack-request-timestamp"] = timestamp;
  if (signature !== null && signature !== undefined) headers["x-slack-signature"] = signature;

  return new Request("http://localhost/api/slack/actions", {
    method: "POST",
    headers,
    body: rawBody,
  });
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
  const eqFilters: Record<string, unknown> = {};
  const gtFilters: Record<string, unknown> = {};
  const chain = {
    eq: (col: string, val: unknown) => {
      eqFilters[col] = val;
      return chain;
    },
    gt: (col: string, val: unknown) => {
      gtFilters[col] = val;
      return chain;
    },
    select: () => ({
      maybeSingle: async () => result,
    }),
    eqFilters,
    gtFilters,
  };
  return chain;
}

// Drain managed callbacks for assertions about the replacement itself. Route
// tests below exercise the actual scheduling boundary without this helper.
async function handleSlackAction(req: Request, deps: Omit<SlackActionDeps, "afterResponse">) {
  const tasks: Array<() => Promise<void>> = [];
  const res = await handleWithScheduler(req, {
    ...deps,
    afterResponse: (task) => {
      tasks.push(task);
    },
  });
  await Promise.all(tasks.map((task) => task()));
  return res;
}

beforeEach(() => {
  vi.stubEnv("SLACK_SIGNING_SECRET", SIGNING_SECRET);
  vi.stubEnv("AGENTGATE_PROJECT", "acme");
  vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "");
  state.serverDbError = null;
  state.after.mockReset();
  state.approvalsSelect.mockReset();
  state.approvalsUpdate.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/slack/actions", () => {
  describe("signature verification", () => {
    it("1. accepts a valid Slack signature through the route handler", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(WITHIN_WINDOW_MS);

      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      state.approvalsUpdate.mockReturnValueOnce(
        mockUpdateChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "approved",
            decided_by: "priya",
            decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
          },
          error: null,
        }),
      );

      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()));
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    });

    it("2. returns 401 on invalid signature without parsing payload or querying DB", async () => {
      const malformedBody = "not-even-form-encoded-{bad-json";
      const req = makeSignedRequest(malformedBody, {
        signature: "v0=" + "0".repeat(64),
      });
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(401);
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it("2b. returns 401 when signature has wrong length or missing v0 prefix", async () => {
      const body = makeSlackBody(makeBlockActionPayload());
      for (const badSig of ["v0=short", "deadbeef", ""]) {
        const req = makeSignedRequest(body, { signature: badSig });
        const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
        expect(res.status).toBe(401);
      }
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it("3. returns 401 when signature or timestamp header is missing", async () => {
      const body = makeSlackBody(makeBlockActionPayload());
      const missingSig = makeSignedRequest(body, { signature: null });
      const missingTs = makeSignedRequest(body, { timestamp: null, signature: "v0=abc" });

      expect((await handleSlackAction(missingSig, { now: () => WITHIN_WINDOW_MS })).status).toBe(
        401,
      );
      expect((await handleSlackAction(missingTs, { now: () => WITHIN_WINDOW_MS })).status).toBe(
        401,
      );
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it("4. returns 401 when SLACK_SIGNING_SECRET is missing without leaking config state", async () => {
      vi.stubEnv("SLACK_SIGNING_SECRET", "");
      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()));
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain("SLACK_SIGNING_SECRET");
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it("5. returns 401 when timestamp is older than 5 minutes", async () => {
      const oldTs = String(WITHIN_WINDOW_TS - 301);
      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()), { timestamp: oldTs });
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(401);
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it("6. returns 401 when timestamp is more than 5 minutes in the future", async () => {
      const futureTs = String(WITHIN_WINDOW_TS + 301);
      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()), {
        timestamp: futureTs,
      });
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(401);
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it.each(["", "abc", "-100", "1700000000.5", " 1700000000"])(
      "returns 401 on malformed timestamp %p",
      async (badTs) => {
        const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()), {
          timestamp: badTs,
        });
        const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
        expect(res.status).toBe(401);
        expect(state.approvalsSelect).not.toHaveBeenCalled();
      },
    );
  });

  describe("payload validation", () => {
    it.each([
      ["missing payload field", "foo=bar"],
      ["invalid JSON payload", new URLSearchParams({ payload: "{bad" }).toString()],
      ["non-object JSON payload", new URLSearchParams({ payload: '"hello"' }).toString()],
      [
        "non-block_actions type",
        makeSlackBody(makeBlockActionPayload({ type: "view_submission" })),
      ],
      ["empty actions array", makeSlackBody(makeBlockActionPayload({ actions: [] }))],
      [
        "invalid UUID value",
        makeSlackBody(
          makeBlockActionPayload({ actions: [{ action_id: "approve", value: "not-a-uuid" }] }),
        ),
      ],
      ["missing user object", makeSlackBody(makeBlockActionPayload({ user: undefined }))],
      ["missing user name and id", makeSlackBody(makeBlockActionPayload({ user: { name: "" } }))],
    ])("7. returns 400 on malformed Slack payload: %s", async (_label, rawBody) => {
      const req = makeSignedRequest(rawBody);
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(400);
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });

    it("8. returns 400 on unsupported action_id", async () => {
      const body = makeSlackBody(
        makeBlockActionPayload({
          actions: [{ action_id: "escalate", value: FAKE_APPROVAL_ID }],
        }),
      );
      const req = makeSignedRequest(body);
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(400);
      expect(state.approvalsSelect).not.toHaveBeenCalled();
    });
  });

  describe("approval decisions and security invariants", () => {
    it("9 & 12. approve action updates status to approved with decided_by and decided_at", async () => {
      const selectChain = mockSelectChain({
        data: {
          id: FAKE_APPROVAL_ID,
          status: "pending",
          decided_by: null,
          decided_at: null,
          created_at: CREATED_AT,
          events: { project: "acme" },
        },
        error: null,
      });
      const updateChain = mockUpdateChain({
        data: {
          id: FAKE_APPROVAL_ID,
          status: "approved",
          decided_by: "priya",
          decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
        },
        error: null,
      });
      state.approvalsSelect.mockReturnValueOnce(selectChain);
      state.approvalsUpdate.mockReturnValueOnce(updateChain);

      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()));
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });

      expect(selectChain.filters).toEqual({
        id: FAKE_APPROVAL_ID,
        "events.project": "acme",
      });
      expect(state.approvalsUpdate).toHaveBeenCalledWith({
        status: "approved",
        decided_by: "priya",
        decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
      });
      expect(updateChain.eqFilters).toEqual({
        id: FAKE_APPROVAL_ID,
        status: "pending",
      });
      expect(updateChain.gtFilters).toEqual({
        created_at: new Date(WITHIN_WINDOW_MS - 120_000).toISOString(),
      });
    });

    it("10. deny action updates status to denied", async () => {
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      const updateChain = mockUpdateChain({
        data: {
          id: FAKE_APPROVAL_ID,
          status: "denied",
          decided_by: "sriman",
          decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
        },
        error: null,
      });
      state.approvalsUpdate.mockReturnValueOnce(updateChain);

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U999", name: "sriman" },
            actions: [{ action_id: "deny", value: FAKE_APPROVAL_ID }],
          }),
        ),
      );
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(state.approvalsUpdate).toHaveBeenCalledWith({
        status: "denied",
        decided_by: "sriman",
        decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
      });
    });

    it("11. falls back to user.id when user.name is absent or empty", async () => {
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      state.approvalsUpdate.mockReturnValueOnce(
        mockUpdateChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "approved",
            decided_by: "U777888",
            decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
          },
          error: null,
        }),
      );

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U777888", name: "" },
          }),
        ),
      );
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(200);
      expect(state.approvalsUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          decided_by: "U777888",
        }),
      );
    });

    it("13. acknowledges expired clicks with 200 and conditionally marks the approval expired", async () => {
      const expiredNowMs = CREATED_MS + 120_000;
      const expiredTs = String(Math.floor(expiredNowMs / 1000));

      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      const expireChain = mockUpdateChain({
        data: { id: FAKE_APPROVAL_ID, status: "expired" },
        error: null,
      });
      state.approvalsUpdate.mockReturnValueOnce(expireChain);

      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()), {
        timestamp: expiredTs,
      });
      const res = await handleSlackAction(req, { now: () => expiredNowMs });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(state.approvalsUpdate).toHaveBeenCalledTimes(1);
      expect(state.approvalsUpdate).toHaveBeenCalledWith({ status: "expired" });
      expect(expireChain.eqFilters).toEqual({ id: FAKE_APPROVAL_ID, status: "pending" });
    });

    it("13b. respects configured AGENTGATE_APPROVAL_TIMEOUT_SECONDS", async () => {
      vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "20");
      const nowMs = CREATED_MS + 20_000;
      const ts = String(Math.floor(nowMs / 1000));

      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      state.approvalsUpdate.mockReturnValueOnce(
        mockUpdateChain({
          data: { id: FAKE_APPROVAL_ID, status: "expired" },
          error: null,
        }),
      );

      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()), { timestamp: ts });
      const res = await handleSlackAction(req, { now: () => nowMs });
      expect(res.status).toBe(200);
      expect(state.approvalsUpdate).toHaveBeenCalledWith({ status: "expired" });
    });

    it("13c. guards against expiry race between initial read and conditional update", async () => {
      const beforeDeadlineMs = CREATED_MS + 119_990;
      const atDeadlineMs = CREATED_MS + 120_000;
      const ts = String(Math.floor(beforeDeadlineMs / 1000));

      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      // First update (approve with created_at > cutoffIso) matches 0 rows due to deadline cutoff.
      const decisionChain = mockUpdateChain({ data: null, error: null });
      const expireChain = mockUpdateChain({
        data: { id: FAKE_APPROVAL_ID, status: "expired" },
        error: null,
      });
      state.approvalsUpdate.mockReturnValueOnce(decisionChain).mockReturnValueOnce(expireChain);

      const now = vi
        .fn<() => number>()
        .mockReturnValueOnce(beforeDeadlineMs) // signature verification
        .mockReturnValueOnce(beforeDeadlineMs) // initial expiry check
        .mockReturnValueOnce(atDeadlineMs); // final update + cutoff

      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()), { timestamp: ts });
      const res = await handleSlackAction(req, { now });
      expect(res.status).toBe(200);
      expect(decisionChain.gtFilters).toEqual({
        created_at: new Date(atDeadlineMs - 120_000).toISOString(),
      });
      expect(state.approvalsUpdate).toHaveBeenNthCalledWith(2, { status: "expired" });
      expect(expireChain.eqFilters).toEqual({ id: FAKE_APPROVAL_ID, status: "pending" });
    });

    it.each(["approved", "denied", "expired"] as const)(
      "14. acknowledges clicks without updating when approval is already %s",
      async (existingStatus) => {
        state.approvalsSelect.mockReturnValueOnce(
          mockSelectChain({
            data: {
              id: FAKE_APPROVAL_ID,
              status: existingStatus,
              decided_by: existingStatus === "expired" ? null : "priya",
              decided_at: existingStatus === "expired" ? null : CREATED_AT,
              created_at: CREATED_AT,
              events: { project: "acme" },
            },
            error: null,
          }),
        );

        const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()));
        const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
        expect(res.status).toBe(200);
        expect(state.approvalsUpdate).not.toHaveBeenCalled();
      },
    );

    it("15. conditional update prevents duplicate decisions while acknowledging both clicks", async () => {
      const pendingRow = {
        id: FAKE_APPROVAL_ID,
        status: "pending",
        decided_by: null,
        decided_at: null,
        created_at: CREATED_AT,
        events: { project: "acme" },
      };

      // Simulate two concurrent requests that both read `pending`, only first wins conditional update.
      // Loser re-reads latest winning record.
      const decidedAt = new Date(WITHIN_WINDOW_MS).toISOString();
      state.approvalsSelect
        .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
        .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
        .mockReturnValueOnce(
          mockSelectChain({
            data: {
              id: FAKE_APPROVAL_ID,
              status: "approved",
              decided_by: "priya",
              decided_at: decidedAt,
              created_at: CREATED_AT,
              events: { project: "acme" },
            },
            error: null,
          }),
        );

      const firstChain = mockUpdateChain({
        data: {
          id: FAKE_APPROVAL_ID,
          status: "approved",
          decided_by: "priya",
          decided_at: new Date(WITHIN_WINDOW_MS).toISOString(),
        },
        error: null,
      });
      const secondChain = mockUpdateChain({ data: null, error: null });
      state.approvalsUpdate.mockReturnValueOnce(firstChain).mockReturnValueOnce(secondChain);

      const req1 = makeSignedRequest(makeSlackBody(makeBlockActionPayload()));
      const req2 = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U999", name: "sriman" },
            actions: [{ action_id: "deny", value: FAKE_APPROVAL_ID }],
          }),
        ),
      );

      const [res1, res2] = await Promise.all([
        handleSlackAction(req1, { now: () => WITHIN_WINDOW_MS }),
        handleSlackAction(req2, { now: () => WITHIN_WINDOW_MS }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(firstChain.eqFilters).toEqual({ id: FAKE_APPROVAL_ID, status: "pending" });
      expect(secondChain.eqFilters).toEqual({ id: FAKE_APPROVAL_ID, status: "pending" });
      // Not expired, so losing concurrent writer must not issue an expire update.
      expect(state.approvalsUpdate).toHaveBeenCalledTimes(2);
    });

    it("16. returns 404 when approval is missing or belongs to another project", async () => {
      const selectChain = mockSelectChain({ data: null, error: null });
      state.approvalsSelect.mockReturnValueOnce(selectChain);

      const req = makeSignedRequest(makeSlackBody(makeBlockActionPayload()));
      const res = await handleSlackAction(req, { now: () => WITHIN_WINDOW_MS });
      expect(res.status).toBe(404);
      expect(selectChain.filters).toEqual({
        id: FAKE_APPROVAL_ID,
        "events.project": "acme",
      });
      expect(state.approvalsUpdate).not.toHaveBeenCalled();
    });

    it("17. returns sanitized 500 on database select/update errors or missing DB env", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Select error
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({ data: null, error: { message: "secret-pg-host-10.0.0.5" } }),
      );
      const selectErrRes = await handleSlackAction(
        makeSignedRequest(makeSlackBody(makeBlockActionPayload())),
        { now: () => WITHIN_WINDOW_MS },
      );
      expect(selectErrRes.status).toBe(500);
      expect(await selectErrRes.text()).not.toContain("secret-pg-host");

      // Update error
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      state.approvalsUpdate.mockReturnValueOnce(
        mockUpdateChain({ data: null, error: { message: "secret-constraint-detail" } }),
      );
      const updateErrRes = await handleSlackAction(
        makeSignedRequest(makeSlackBody(makeBlockActionPayload())),
        { now: () => WITHIN_WINDOW_MS },
      );
      expect(updateErrRes.status).toBe(500);
      expect(await updateErrRes.text()).not.toContain("secret-constraint-detail");

      // serverDb throws
      state.serverDbError = new Error("Missing SUPABASE_URL");
      const envErrRes = await handleSlackAction(
        makeSignedRequest(makeSlackBody(makeBlockActionPayload())),
        { now: () => WITHIN_WINDOW_MS },
      );
      expect(envErrRes.status).toBe(500);
      expect(await envErrRes.text()).not.toContain("SUPABASE_URL");

      errSpy.mockRestore();
    });
  });

  describe("SLK-4 message replacement", () => {
    const VALID_RESPONSE_URL = "https://hooks.slack.com/actions/T123/456/secret-token";
    const SAMPLE_MESSAGE = {
      text: "AgentGate approval needed: sql for prod-db",
      blocks: [
        {
          type: "header",
          text: { type: "plain_text", text: "AgentGate approval needed" },
        },
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: "*User*\nclaude" },
            { type: "mrkdwn", text: "*Tool*\nsql" },
          ],
        },
        {
          type: "section",
          text: { type: "mrkdwn", text: "*Command*\n```DROP TABLE users```" },
        },
        {
          type: "actions",
          elements: [
            { type: "button", action_id: "approve", value: FAKE_APPROVAL_ID },
            { type: "button", action_id: "deny", value: FAKE_APPROVAL_ID },
          ],
        },
      ],
    };

    function stubPendingDecision(
      status: "approved" | "denied",
      decidedBy: string,
      updateComplete?: Promise<void>,
    ) {
      const decidedAt = new Date(WITHIN_WINDOW_MS).toISOString();
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      const updateChain = mockUpdateChain({
        data: {
          id: FAKE_APPROVAL_ID,
          status,
          decided_by: decidedBy,
          decided_at: decidedAt,
        },
        error: null,
      });
      if (updateComplete) {
        const { maybeSingle } = updateChain.select();
        updateChain.select = () => ({
          maybeSingle: async () => {
            await updateComplete;
            return maybeSingle();
          },
        });
      }
      state.approvalsUpdate.mockReturnValueOnce(updateChain);
      return decidedAt;
    }

    it("replaces original Slack message on approval with actor, exact timestamp, original command, and no buttons", async () => {
      const decidedAt = stubPendingDecision("approved", "priya");
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            response_url: VALID_RESPONSE_URL,
            message: SAMPLE_MESSAGE,
          }),
        ),
      );
      const res = await handleSlackAction(req, {
        now: () => WITHIN_WINDOW_MS,
        fetch: mockFetch as unknown as typeof fetch,
      });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledOnce();

      const [calledUrl, init] = mockFetch.mock.calls[0];
      expect(calledUrl).toBe(VALID_RESPONSE_URL);
      expect(init.method).toBe("POST");
      expect(init.redirect).toBe("error");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.signal.aborted).toBe(false);

      const body = JSON.parse(init.body as string);
      expect(body.replace_original).toBe(true);
      expect(body.text).toContain("✅ Approved");
      expect(body.text).toContain("priya");
      expect(body.text).toContain(decidedAt);
      expect(body.text).toContain("DROP TABLE users");

      const serializedBlocks = JSON.stringify(body.blocks);
      expect(serializedBlocks).toContain("✅ Approved");
      expect(serializedBlocks).toContain("priya");
      expect(serializedBlocks).toContain(decidedAt);
      expect(serializedBlocks).toContain("DROP TABLE users");
      expect(body.blocks.some((b: { type: string }) => b.type === "actions")).toBe(false);
      expect(serializedBlocks).not.toContain('"button"');
    });

    it("replaces original Slack message on denial with ❌ Denied and exact decided_at", async () => {
      const decidedAt = stubPendingDecision("denied", "sriman");
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U999", name: "sriman" },
            actions: [{ action_id: "deny", value: FAKE_APPROVAL_ID }],
            response_url: "https://hooks.slack-gov.com/actions/T123/456/gov-token",
            message: { text: "git push --force origin main" },
          }),
        ),
      );
      const res = await handleSlackAction(req, {
        now: () => WITHIN_WINDOW_MS,
        fetch: mockFetch as unknown as typeof fetch,
      });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledOnce();

      const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
      expect(body.replace_original).toBe(true);
      expect(body.text).toContain("❌ Denied");
      expect(body.text).toContain("sriman");
      expect(body.text).toContain(decidedAt);
      expect(body.text).toContain("git push --force origin main");
      expect(body.blocks.some((b: { type: string }) => b.type === "actions")).toBe(false);
    });

    it("validates Slack response_url strictly (HTTPS + trusted Slack hosts only)", () => {
      expect(validateSlackResponseUrl("https://hooks.slack.com/actions/T/1/abc")).toBe(
        "https://hooks.slack.com/actions/T/1/abc",
      );
      expect(validateSlackResponseUrl("https://edge.hooks.slack.com/actions/T/1/abc")).toBe(
        "https://edge.hooks.slack.com/actions/T/1/abc",
      );
      expect(validateSlackResponseUrl("https://hooks.slack-gov.com/actions/T/1/abc")).toBe(
        "https://hooks.slack-gov.com/actions/T/1/abc",
      );
      expect(validateSlackResponseUrl("https://sub.hooks.slack-gov.com/actions/T/1/abc")).toBe(
        "https://sub.hooks.slack-gov.com/actions/T/1/abc",
      );

      for (const badUrl of [
        "",
        "not-a-url",
        "http://hooks.slack.com/actions/T/1/abc",
        "https://evil.com/actions/T/1/abc",
        "https://hooks.slack.com.evil.com/actions/T/1/abc",
        "https://evil-hooks.slack.com/actions/T/1/abc",
        "https://slack.com/api/chat.update",
        "https://user:pass@hooks.slack.com/actions/T/1/abc",
        "https://hooks.slack.com:8443/actions/T/1/abc",
        "https://127.0.0.1/actions",
      ]) {
        expect(validateSlackResponseUrl(badUrl)).toBeNull();
      }
    });

    it("rejects untrusted response_url safely without calling fetch while preserving decision", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      stubPendingDecision("approved", "priya");
      const mockFetch = vi.fn();

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            response_url: "https://evil.example.com/steal-token",
            message: SAMPLE_MESSAGE,
          }),
        ),
      );
      const res = await handleSlackAction(req, {
        now: () => WITHIN_WINDOW_MS,
        fetch: mockFetch as unknown as typeof fetch,
      });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it("keeps saved decision and returns { ok: true } when Slack replacement network request fails", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Network rejection
      stubPendingDecision("approved", "priya");
      const throwingFetch = vi
        .fn()
        .mockRejectedValue(new Error(`connect failed for ${VALID_RESPONSE_URL}`));
      const res1 = await handleSlackAction(
        makeSignedRequest(
          makeSlackBody(
            makeBlockActionPayload({ response_url: VALID_RESPONSE_URL, message: SAMPLE_MESSAGE }),
          ),
        ),
        { now: () => WITHIN_WINDOW_MS, fetch: throwingFetch as unknown as typeof fetch },
      );
      expect(res1.status).toBe(200);
      expect(await res1.json()).toEqual({ ok: true });
      expect(errSpy).toHaveBeenCalledWith(
        "[api/slack/actions] Slack message update failed:",
        "connect failed for [redacted-url]",
      );

      // Non-OK HTTP status from Slack
      stubPendingDecision("denied", "sriman");
      const errorStatusFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
      const res2 = await handleSlackAction(
        makeSignedRequest(
          makeSlackBody(
            makeBlockActionPayload({
              actions: [{ action_id: "deny", value: FAKE_APPROVAL_ID }],
              response_url: VALID_RESPONSE_URL,
              message: SAMPLE_MESSAGE,
            }),
          ),
        ),
        { now: () => WITHIN_WINDOW_MS, fetch: errorStatusFetch as unknown as typeof fetch },
      );
      expect(res2.status).toBe(200);
      expect(await res2.json()).toEqual({ ok: true });

      errSpy.mockRestore();
    });

    it("waits for the durable decision, ACKs before Slack fetch, then aborts a stalled managed refresh", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(WITHIN_WINDOW_MS);
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      let finishUpdate!: () => void;
      const updateComplete = new Promise<void>((resolve) => {
        finishUpdate = resolve;
      });
      stubPendingDecision("approved", "priya", updateComplete);

      let capturedSignal: AbortSignal | undefined;
      const hangingFetch = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason ?? new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        });
      });

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({ response_url: VALID_RESPONSE_URL, message: SAMPLE_MESSAGE }),
        ),
      );
      vi.stubGlobal("fetch", hangingFetch);
      const ack = vi.fn();
      const pendingRes = POST(req).then((res) => {
        ack();
        return res;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(state.approvalsUpdate).toHaveBeenCalledOnce();
      expect(ack).not.toHaveBeenCalled();
      expect(state.after).not.toHaveBeenCalled();
      expect(hangingFetch).not.toHaveBeenCalled();

      finishUpdate();
      const res = await pendingRes;
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(state.after).toHaveBeenCalledOnce();
      expect(hangingFetch).not.toHaveBeenCalled();

      const refresh = state.after.mock.calls[0][0]();
      expect(hangingFetch).toHaveBeenCalledOnce();
      expect(capturedSignal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(SLACK_REPLACEMENT_TIMEOUT_MS);
      await refresh;
      expect(capturedSignal?.aborted).toBe(true);
      expect(errSpy).toHaveBeenCalledWith(
        "[api/slack/actions] Slack message update failed:",
        expect.stringContaining("timed out"),
      );

      errSpy.mockRestore();
    });

    it("acknowledges a saved decision even if the post-response scheduler fails", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(Date, "now").mockReturnValue(WITHIN_WINDOW_MS);
      stubPendingDecision("approved", "priya");
      state.after.mockImplementationOnce(() => {
        throw new Error("scheduler unavailable");
      });
      const mockFetch = vi.fn();
      vi.stubGlobal("fetch", mockFetch);

      const req = makeSignedRequest(
        makeSlackBody(makeBlockActionPayload({ response_url: VALID_RESPONSE_URL })),
      );
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(state.approvalsUpdate).toHaveBeenCalledOnce();
      expect(state.after).toHaveBeenCalledOnce();
      expect(mockFetch).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledWith(
        "[api/slack/actions] could not schedule Slack message update",
      );
    });

    it("rejects redirects with redirect: 'error' and still returns { ok: true }", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      stubPendingDecision("approved", "priya");

      const redirectFetch = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
        if (init?.redirect === "error") {
          return Promise.reject(new TypeError("unexpected redirect"));
        }
        return Promise.resolve(new Response(null, { status: 200 }));
      });

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({ response_url: VALID_RESPONSE_URL, message: SAMPLE_MESSAGE }),
        ),
      );
      const res = await handleSlackAction(req, {
        now: () => WITHIN_WINDOW_MS,
        fetch: redirectFetch as unknown as typeof fetch,
      });

      expect(redirectFetch).toHaveBeenCalledOnce();
      expect(redirectFetch.mock.calls[0][1]?.redirect).toBe("error");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(state.approvalsUpdate).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        "[api/slack/actions] Slack message update failed:",
        "unexpected redirect",
      );

      errSpy.mockRestore();
    });

    it("updates Slack message with actual status and actor when already approved", async () => {
      const decidedAt = "2026-12-02T10:00:15.000Z";
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "approved",
            decided_by: "priya",
            decided_at: decidedAt,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );

      // Different user tries to deny an already-approved request.
      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U999", name: "sriman" },
            actions: [{ action_id: "deny", value: FAKE_APPROVAL_ID }],
            response_url: VALID_RESPONSE_URL,
            message: SAMPLE_MESSAGE,
          }),
        ),
      );
      const res = await handleSlackAction(req, {
        now: () => WITHIN_WINDOW_MS,
        fetch: mockFetch as unknown as typeof fetch,
      });

      expect(res.status).toBe(200);
      expect(state.approvalsUpdate).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledOnce();

      const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
      expect(body.replace_original).toBe(true);
      expect(body.text).toContain("✅ Approved");
      expect(body.text).toContain("priya");
      expect(body.text).toContain(decidedAt);
      expect(body.text).toContain("DROP TABLE users");
      expect(body.text).not.toContain("sriman");
      expect(body.text).not.toContain("❌ Denied");
      expect(body.blocks.some((b: { type: string }) => b.type === "actions")).toBe(false);
    });

    it("updates Slack message with actual status and actor when already denied", async () => {
      const decidedAt = "2026-12-02T10:00:20.000Z";
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "denied",
            decided_by: "sriman",
            decided_at: decidedAt,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U123", name: "priya" },
            actions: [{ action_id: "approve", value: FAKE_APPROVAL_ID }],
            response_url: VALID_RESPONSE_URL,
            message: SAMPLE_MESSAGE,
          }),
        ),
      );
      const res = await handleSlackAction(req, {
        now: () => WITHIN_WINDOW_MS,
        fetch: mockFetch as unknown as typeof fetch,
      });

      expect(res.status).toBe(200);
      expect(state.approvalsUpdate).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledOnce();

      const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
      expect(body.replace_original).toBe(true);
      expect(body.text).toContain("❌ Denied");
      expect(body.text).toContain("sriman");
      expect(body.text).toContain(decidedAt);
      expect(body.text).toContain("DROP TABLE users");
      expect(body.text).not.toContain("priya");
      expect(body.blocks.some((b: { type: string }) => b.type === "actions")).toBe(false);
    });

    it("updates Slack message with expired status when approval has expired", async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });
      const expiredMs = CREATED_MS + 120_000;
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "pending",
            decided_by: null,
            decided_at: null,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      state.approvalsUpdate.mockReturnValueOnce(
        mockUpdateChain({
          data: { id: FAKE_APPROVAL_ID, status: "expired", decided_by: null, decided_at: null },
          error: null,
        }),
      );

      const req = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            response_url: VALID_RESPONSE_URL,
            message: SAMPLE_MESSAGE,
          }),
        ),
        { timestamp: String(Math.floor(expiredMs / 1000)) },
      );
      const res = await handleSlackAction(req, {
        now: () => expiredMs,
        fetch: mockFetch as unknown as typeof fetch,
      });

      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledOnce();

      const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
      expect(body.replace_original).toBe(true);
      expect(body.text).toContain("Expired");
      expect(body.text).toContain("DROP TABLE users");
      expect(body.text).not.toContain("✅ Approved");
      expect(body.text).not.toContain("❌ Denied");
      expect(body.blocks.some((b: { type: string }) => b.type === "actions")).toBe(false);
    });

    it("acknowledges both concurrent clicks and refreshes with the winning decision", async () => {
      const decidedAt = new Date(WITHIN_WINDOW_MS).toISOString();
      const pendingRow = {
        id: FAKE_APPROVAL_ID,
        status: "pending",
        decided_by: null,
        decided_at: null,
        created_at: CREATED_AT,
        events: { project: "acme" },
      };

      state.approvalsSelect
        .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
        .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
        .mockReturnValueOnce(
          mockSelectChain({
            data: {
              id: FAKE_APPROVAL_ID,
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
              id: FAKE_APPROVAL_ID,
              status: "approved",
              decided_by: "priya",
              decided_at: decidedAt,
            },
            error: null,
          }),
        )
        .mockReturnValueOnce(mockUpdateChain({ data: null, error: null }));

      const mockFetch = vi.fn().mockResolvedValue({ ok: true });
      const req1 = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U123", name: "priya" },
            actions: [{ action_id: "approve", value: FAKE_APPROVAL_ID }],
            response_url: VALID_RESPONSE_URL,
            message: SAMPLE_MESSAGE,
          }),
        ),
      );
      const req2 = makeSignedRequest(
        makeSlackBody(
          makeBlockActionPayload({
            user: { id: "U999", name: "sriman" },
            actions: [{ action_id: "deny", value: FAKE_APPROVAL_ID }],
            response_url: VALID_RESPONSE_URL,
            message: SAMPLE_MESSAGE,
          }),
        ),
      );

      const [res1, res2] = await Promise.all([
        handleSlackAction(req1, {
          now: () => WITHIN_WINDOW_MS,
          fetch: mockFetch as unknown as typeof fetch,
        }),
        handleSlackAction(req2, {
          now: () => WITHIN_WINDOW_MS,
          fetch: mockFetch as unknown as typeof fetch,
        }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      for (const call of mockFetch.mock.calls) {
        const body = JSON.parse(call[1].body as string);
        expect(body.text).toContain("✅ Approved");
        expect(body.text).toContain("priya");
        expect(body.text).not.toContain("sriman");
        expect(body.text).not.toContain("❌ Denied");
      }
    });

    it("enforces response_url SSRF validation on already-decided/expired replies and skips fetch for invalid IDs or not-found", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const mockFetch = vi.fn();

      // Already decided with untrusted response_url -> acknowledge, no fetch.
      state.approvalsSelect.mockReturnValueOnce(
        mockSelectChain({
          data: {
            id: FAKE_APPROVAL_ID,
            status: "approved",
            decided_by: "priya",
            decided_at: CREATED_AT,
            created_at: CREATED_AT,
            events: { project: "acme" },
          },
          error: null,
        }),
      );
      const untrustedRes = await handleSlackAction(
        makeSignedRequest(
          makeSlackBody(
            makeBlockActionPayload({
              response_url: "https://evil.example.com/steal",
              message: SAMPLE_MESSAGE,
            }),
          ),
        ),
        { now: () => WITHIN_WINDOW_MS, fetch: mockFetch as unknown as typeof fetch },
      );
      expect(untrustedRes.status).toBe(200);

      // Invalid UUID -> 400, no fetch
      const invalidIdRes = await handleSlackAction(
        makeSignedRequest(
          makeSlackBody(
            makeBlockActionPayload({
              actions: [{ action_id: "approve", value: "not-a-uuid" }],
              response_url: VALID_RESPONSE_URL,
              message: SAMPLE_MESSAGE,
            }),
          ),
        ),
        { now: () => WITHIN_WINDOW_MS, fetch: mockFetch as unknown as typeof fetch },
      );
      expect(invalidIdRes.status).toBe(400);

      // Missing / cross-project (404) -> no fetch
      state.approvalsSelect.mockReturnValueOnce(mockSelectChain({ data: null, error: null }));
      const notFoundRes = await handleSlackAction(
        makeSignedRequest(
          makeSlackBody(
            makeBlockActionPayload({ response_url: VALID_RESPONSE_URL, message: SAMPLE_MESSAGE }),
          ),
        ),
        { now: () => WITHIN_WINDOW_MS, fetch: mockFetch as unknown as typeof fetch },
      );
      expect(notFoundRes.status).toBe(404);
      expect(mockFetch).not.toHaveBeenCalled();

      errSpy.mockRestore();
    });
  });
});
