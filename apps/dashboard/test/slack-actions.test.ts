import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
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

import { POST } from "@/app/api/slack/actions/route";
import { handleSlackAction } from "@/lib/slack-actions";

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

beforeEach(() => {
  vi.stubEnv("SLACK_SIGNING_SECRET", SIGNING_SECRET);
  vi.stubEnv("AGENTGATE_PROJECT", "acme");
  vi.stubEnv("AGENTGATE_APPROVAL_TIMEOUT_SECONDS", "");
  state.serverDbError = null;
  state.approvalsSelect.mockReset();
  state.approvalsUpdate.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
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

    it("13. rejects expired approval with 409 and conditionally marks it expired", async () => {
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
      expect(res.status).toBe(409);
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
      expect(res.status).toBe(409);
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
      expect(res.status).toBe(409);
      expect(decisionChain.gtFilters).toEqual({
        created_at: new Date(atDeadlineMs - 120_000).toISOString(),
      });
      expect(state.approvalsUpdate).toHaveBeenNthCalledWith(2, { status: "expired" });
      expect(expireChain.eqFilters).toEqual({ id: FAKE_APPROVAL_ID, status: "pending" });
    });

    it.each(["approved", "denied", "expired"] as const)(
      "14. returns 409 without updating when approval is already %s",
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
        expect(res.status).toBe(409);
        expect(state.approvalsUpdate).not.toHaveBeenCalled();
      },
    );

    it("15. conditional update prevents duplicate or concurrent decisions (0 rows updated -> 409)", async () => {
      const pendingRow = {
        id: FAKE_APPROVAL_ID,
        status: "pending",
        decided_by: null,
        decided_at: null,
        created_at: CREATED_AT,
        events: { project: "acme" },
      };

      // Simulate two concurrent requests that both read `pending`, only first wins conditional update.
      state.approvalsSelect
        .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }))
        .mockReturnValueOnce(mockSelectChain({ data: pendingRow, error: null }));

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
      expect(res2.status).toBe(409);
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
});
