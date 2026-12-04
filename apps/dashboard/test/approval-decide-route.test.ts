import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookieToken: undefined as string | undefined,
  decideApproval: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "agentgate_session" && mocks.cookieToken ? { value: mocks.cookieToken } : undefined,
  }),
}));

vi.mock("@/lib/approvals", async () => {
  const actual = await vi.importActual<typeof import("@/lib/approvals")>("@/lib/approvals");
  return {
    ...actual,
    decideApproval: (...args: Parameters<typeof actual.decideApproval>) =>
      mocks.decideApproval(...args),
  };
});

import { POST } from "@/app/api/approvals/[id]/decide/route";
import { createSession } from "@/lib/auth";

const SESSION_SECRET = "synthetic-session-secret-for-decide-route";
const APPROVAL_UUID = "22222222-2222-4222-8222-222222222222";

function makeReq(
  body: unknown,
  headerOverrides: Record<string, string | null> = {},
  url = `http://localhost/api/approvals/${APPROVAL_UUID}/decide`,
) {
  const headers = new Headers({
    origin: "http://localhost",
    "content-type": "application/json",
  });
  for (const [key, value] of Object.entries(headerOverrides)) {
    if (value === null) {
      headers.delete(key);
    } else {
      headers.set(key, value);
    }
  }
  return new Request(url, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("DASHBOARD_SESSION_SECRET", SESSION_SECRET);
  mocks.cookieToken = undefined;
  mocks.decideApproval.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/approvals/[id]/decide", () => {
  it("rejects wrong-origin, missing-origin, and cross-site requests with 403 before decideApproval runs", async () => {
    mocks.cookieToken = await createSession();

    const invalidRequests = [
      makeReq({ action: "approve" }, { origin: "https://evil.example" }),
      makeReq({ action: "approve" }, { origin: "http://localhost:3001" }),
      makeReq({ action: "approve" }, { origin: "https://localhost" }),
      makeReq({ action: "approve" }, { origin: "null" }),
      makeReq({ action: "approve" }, { origin: "http://localhost/dashboard" }),
      makeReq({ action: "approve" }, { origin: null }),
      makeReq({ action: "approve" }, { "sec-fetch-site": "cross-site" }),
      makeReq({ action: "approve" }, { "sec-fetch-site": "same-site" }),
    ];

    for (const req of invalidRequests) {
      const res = await POST(req, {
        params: Promise.resolve({ id: APPROVAL_UUID }),
      });
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it("rejects non-JSON and missing Content-Type requests with 415 before decideApproval runs", async () => {
    mocks.cookieToken = await createSession();

    const nonJsonTypes: Array<string | null> = [
      null,
      "",
      "text/plain",
      "text/plain; charset=utf-8",
      "application/x-www-form-urlencoded",
      "multipart/form-data; boundary=----agentgate",
      "application/json-patch+json",
      "text/plain; application/json",
    ];

    for (const contentType of nonJsonTypes) {
      const res = await POST(makeReq({ action: "approve" }, { "content-type": contentType }), {
        params: Promise.resolve({ id: APPROVAL_UUID }),
      });
      expect(res.status).toBe(415);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it("accepts same-origin proxy headers and application/json with charset", async () => {
    mocks.cookieToken = await createSession();
    const approval = {
      id: APPROVAL_UUID,
      status: "approved" as const,
      decided_by: "dashboard",
      decided_at: "2026-12-03T10:00:00.000Z",
    };
    mocks.decideApproval.mockResolvedValueOnce({ ok: true, approval });

    const res = await POST(
      makeReq(
        { action: "approve" },
        {
          origin: "https://dashboard.agentgate.dev",
          "x-forwarded-host": "dashboard.agentgate.dev",
          "x-forwarded-proto": "https",
          "sec-fetch-site": "same-origin",
          "content-type": "Application/JSON; charset=utf-8",
        },
        `http://internal.local/api/approvals/${APPROVAL_UUID}/decide`,
      ),
      { params: Promise.resolve({ id: APPROVAL_UUID }) },
    );
    expect(res.status).toBe(200);
    expect(mocks.decideApproval).toHaveBeenCalledWith(APPROVAL_UUID, "approve", "dashboard");
  });

  it("rejects oversized request bodies exceeding 4 KB with 413 before decideApproval runs", async () => {
    mocks.cookieToken = await createSession();

    const oversizedPayload = JSON.stringify({
      action: "approve",
      padding: "a".repeat(5 * 1024),
    });
    const res = await POST(makeReq(oversizedPayload), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"action":"approve","p":"'));
        controller.enqueue(new TextEncoder().encode("b".repeat(5 * 1024)));
        controller.close();
      },
    });
    const streamedReq = new Request(`http://localhost/api/approvals/${APPROVAL_UUID}/decide`, {
      method: "POST",
      headers: {
        origin: "http://localhost",
        "content-type": "application/json",
      },
      body: stream,
      duplex: "half",
    } as RequestInit);
    const streamedRes = await POST(streamedReq, {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(streamedRes.status).toBe(413);
    expect(streamedRes.headers.get("cache-control")).toBe("no-store");
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it("returns 401 when session cookie is missing", async () => {
    const res = await POST(makeReq({ action: "approve" }), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it("returns 401 when session cookie is invalid or tampered", async () => {
    mocks.cookieToken = "tampered.session.token";
    const res = await POST(makeReq({ action: "approve" }), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it("approves an approval when authenticated and calls decideApproval with 'dashboard'", async () => {
    mocks.cookieToken = await createSession();
    const approval = {
      id: APPROVAL_UUID,
      status: "approved" as const,
      decided_by: "dashboard",
      decided_at: "2026-12-03T10:00:00.000Z",
    };
    mocks.decideApproval.mockResolvedValueOnce({ ok: true, approval });

    const res = await POST(makeReq({ action: "approve" }), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, approval });
    expect(mocks.decideApproval).toHaveBeenCalledWith(APPROVAL_UUID, "approve", "dashboard");
  });

  it("denies an approval when authenticated and calls decideApproval with 'dashboard'", async () => {
    mocks.cookieToken = await createSession();
    const approval = {
      id: APPROVAL_UUID,
      status: "denied" as const,
      decided_by: "dashboard",
      decided_at: "2026-12-03T10:00:05.000Z",
    };
    mocks.decideApproval.mockResolvedValueOnce({ ok: true, approval });

    const res = await POST(makeReq({ action: "deny" }), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, approval });
    expect(mocks.decideApproval).toHaveBeenCalledWith(APPROVAL_UUID, "deny", "dashboard");
  });

  it("returns 400 for invalid action, invalid JSON, or invalid approval ID", async () => {
    mocks.cookieToken = await createSession();

    for (const badBody of ["{invalid", "", { action: "escalate" }, { action: 123 }, {}]) {
      const res = await POST(makeReq(badBody), {
        params: Promise.resolve({ id: APPROVAL_UUID }),
      });
      expect(res.status).toBe(400);
    }

    const badIdRes = await POST(makeReq({ action: "approve" }), {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(badIdRes.status).toBe(400);
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it("maps not_found to 404 and already_decided / expired conflicts to 409", async () => {
    mocks.cookieToken = await createSession();

    mocks.decideApproval.mockResolvedValueOnce({ ok: false, reason: "not_found" });
    expect(
      (
        await POST(makeReq({ action: "approve" }), {
          params: Promise.resolve({ id: APPROVAL_UUID }),
        })
      ).status,
    ).toBe(404);

    mocks.decideApproval.mockResolvedValueOnce({ ok: false, reason: "already_decided" });
    expect(
      (
        await POST(makeReq({ action: "approve" }), {
          params: Promise.resolve({ id: APPROVAL_UUID }),
        })
      ).status,
    ).toBe(409);

    mocks.decideApproval.mockResolvedValueOnce({ ok: false, reason: "expired" });
    expect(
      (
        await POST(makeReq({ action: "deny" }), {
          params: Promise.resolve({ id: APPROVAL_UUID }),
        })
      ).status,
    ).toBe(409);
  });

  it("returns sanitized 500 on unexpected decideApproval errors", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.cookieToken = await createSession();
    mocks.decideApproval.mockRejectedValueOnce(new Error("secret-pg-connection-error"));

    const res = await POST(makeReq({ action: "approve" }), {
      params: Promise.resolve({ id: APPROVAL_UUID }),
    });
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toContain("secret-pg-connection-error");
    errSpy.mockRestore();
  });
});
