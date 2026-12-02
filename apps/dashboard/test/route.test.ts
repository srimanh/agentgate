import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const insert = vi.fn();
vi.mock("@/lib/supabase", () => ({
  serverDb: () => ({
    from: () => ({ insert: (row: unknown) => insert(row) }),
  }),
}));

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
  insert.mockReset();
  insert.mockReturnValue({
    select: () => ({ single: async () => ({ data: { id: "uuid-1" }, error: null }) }),
  });
});
afterEach(() => vi.unstubAllEnvs());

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
    spy.mockRestore();
  });
});
