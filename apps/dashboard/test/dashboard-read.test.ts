import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/lib/auth";
import { GET } from "@/app/api/dashboard/read/route";

const state = vi.hoisted(() => ({ token: undefined as string | undefined, db: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (state.token ? { value: state.token } : undefined) }),
}));
vi.mock("@/lib/supabase", () => ({ serverDb: state.db }));

const id = "00000000-0000-4000-8000-000000000001";
const get = (query = "") => GET(new Request(`https://example.test/api/dashboard/read${query}`));

function setupQueries() {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
  const from = vi.fn().mockReturnValue(builder);
  state.db.mockReturnValue({ from });
  return { builder, from };
}

beforeEach(() => {
  vi.stubEnv("DASHBOARD_SESSION_SECRET", "synthetic-read-tests-secret");
  vi.stubEnv("AGENTGATE_PROJECT", "payments");
  state.db.mockReset();
  state.token = undefined;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("private dashboard reads", () => {
  it("rejects missing, tampered and expired sessions without accessing the database", async () => {
    const current = await createSession();
    for (const token of [undefined, `x${current}`, await createSession(0)]) {
      state.token = token;
      const response = await get();
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(state.db).not.toHaveBeenCalled();
  });

  it("scopes event and approval feeds to the server project, not the query string", async () => {
    state.token = await createSession();
    const { builder, from } = setupQueries();
    expect((await get("?project=inventory")).status).toBe(200);
    expect(from).toHaveBeenCalledWith("events");
    expect(builder.eq).toHaveBeenCalledWith("project", "payments");
    expect((await get("?view=approvals&project=inventory")).status).toBe(200);
    expect(from).toHaveBeenCalledWith("approvals");
    expect(builder.select).toHaveBeenLastCalledWith(expect.stringContaining("events!inner"));
    expect(builder.eq).toHaveBeenLastCalledWith("events.project", "payments");
  });

  it("does not reveal or query approval history for an event outside the project", async () => {
    state.token = await createSession();
    const { builder, from } = setupQueries();
    const response = await get(`?view=detail&id=${id}&project=inventory`);
    expect(response.status).toBe(404);
    expect(builder.eq).toHaveBeenCalledWith("project", "payments");
    expect(builder.eq).toHaveBeenCalledWith("id", id);
    expect(from.mock.calls).toEqual([["events"]]);
  });

  it("scopes detail history and omits internal database relationship data", async () => {
    state.token = await createSession();
    const { builder } = setupQueries();
    builder.maybeSingle.mockResolvedValue({ data: { id, project: "payments" }, error: null });
    builder.limit.mockResolvedValue({
      data: [{ id, events: { project: "payments" } }],
      error: null,
    });
    const response = await get(`?view=detail&id=${id}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      event: { id, project: "payments" },
      approvals: [{ id }],
    });
    expect(builder.eq).toHaveBeenCalledWith("events.project", "payments");
    expect(builder.eq).toHaveBeenCalledWith("event_id", id);
  });

  it("scopes all three counts to the server project and disables caching", async () => {
    state.token = await createSession();
    const { builder, from } = setupQueries();
    builder.gte
      .mockResolvedValueOnce({ count: 2, error: null })
      .mockResolvedValueOnce({ count: 1, error: null })
      .mockResolvedValueOnce({ count: 0, error: null });
    const response = await get("?view=counts&project=inventory");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ allow: 2, ask: 1, block: 0 });
    expect(from.mock.calls).toEqual([["events"], ["events"], ["events"]]);
    expect(builder.eq.mock.calls.filter(([key]) => key === "project")).toEqual([
      ["project", "payments"],
      ["project", "payments"],
      ["project", "payments"],
    ]);
  });

  it("returns a generic error when the database rejects a read", async () => {
    state.token = await createSession();
    const { builder } = setupQueries();
    builder.limit.mockResolvedValue({ data: null, error: { message: "database internals" } });
    const response = await get();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Could not load dashboard data" });
  });
});
