import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/lib/auth";
import { GET } from "@/app/api/setup/status/route";
import { getSetupStatus } from "@/lib/setup-status";

const state = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (state.token ? { value: state.token } : undefined) }),
}));

const values = {
  AGENTGATE_PROJECT: "private-project",
  AGENTGATE_PROJECT_KEY: "private-project-key",
  DASHBOARD_PASSWORD: "private-password",
  DASHBOARD_SESSION_SECRET: "private-session-secret",
  SUPABASE_URL: "https://private.example.test",
  SUPABASE_SERVICE_ROLE_KEY: "private-service-key",
  SLACK_BOT_TOKEN: "private-bot-token",
  SLACK_SIGNING_SECRET: "private-signing-secret",
  SLACK_CHANNEL_ID: "C123",
  GITHUB_PR_PILOT_ENABLED: "true",
  GITHUB_PR_WEBHOOK_SECRET: "private-webhook-secret",
  GITHUB_PR_REPOSITORY_ID: "12345",
  GITHUB_PR_SLACK_CHANNEL_ID: "C456",
};
const configured = { configured: true, status: "configured" };
const missing = { configured: false, status: "not_configured" };
const get = (query = "") => GET(new Request(`https://example.test/api/setup/status${query}`));

beforeEach(() => {
  for (const key of Object.keys(values)) vi.stubEnv(key, "");
  state.token = undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("No remote requests allowed");
    }),
  );
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function configure() {
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

describe("setup readiness configuration", () => {
  it("reports missing config and disabled receiver, including whitespace-only values", () => {
    for (const key of Object.keys(values)) vi.stubEnv(key, "   ");
    expect(getSetupStatus()).toEqual({
      project: missing,
      dashboardAuth: missing,
      supabaseServer: missing,
      slack: missing,
      githubReceiver: { enabled: false, configured: false, status: "disabled" },
    });
  });

  it("returns only allowlisted booleans and status enums, never raw values", () => {
    configure();
    const result = getSetupStatus();
    expect(result).toEqual({
      project: configured,
      dashboardAuth: configured,
      supabaseServer: configured,
      slack: configured,
      githubReceiver: { enabled: true, configured: true, status: "configured" },
    });
    for (const value of Object.values(values)) {
      if (value !== "true") expect(JSON.stringify(result)).not.toContain(value);
    }
  });

  it.each([
    ["AGENTGATE_PROJECT", "project"],
    ["AGENTGATE_PROJECT_KEY", "project"],
    ["DASHBOARD_PASSWORD", "dashboardAuth"],
    ["DASHBOARD_SESSION_SECRET", "dashboardAuth"],
    ["SUPABASE_URL", "supabaseServer"],
    ["SUPABASE_SERVICE_ROLE_KEY", "supabaseServer"],
    ["SLACK_BOT_TOKEN", "slack"],
    ["SLACK_SIGNING_SECRET", "slack"],
    ["SLACK_CHANNEL_ID", "slack"],
  ] as const)("requires %s for %s", (key, section) => {
    configure();
    vi.stubEnv(key, "");
    expect(getSetupStatus()[section]).toEqual(missing);
  });

  it.each([
    ["GITHUB_PR_WEBHOOK_SECRET", ""],
    ["GITHUB_PR_REPOSITORY_ID", "invalid"],
    ["GITHUB_PR_REPOSITORY_ID", "9007199254740992"],
    ["GITHUB_PR_SLACK_CHANNEL_ID", "invalid"],
    ["SLACK_BOT_TOKEN", ""],
  ])("reports enabled but incomplete receiver for %s", (key, value) => {
    configure();
    vi.stubEnv(key, value);
    expect(getSetupStatus().githubReceiver).toEqual({
      enabled: true,
      configured: false,
      status: "not_configured",
    });
  });

  it("keeps receiver enablement separate from configuration", () => {
    configure();
    vi.stubEnv("GITHUB_PR_PILOT_ENABLED", "false");
    expect(getSetupStatus().githubReceiver).toEqual({
      enabled: false,
      configured: true,
      status: "disabled",
    });
  });
});

describe("GET /api/setup/status", () => {
  it("rejects missing, forged, expired sessions and missing signing secret", async () => {
    configure();
    const valid = await createSession();
    for (const token of [undefined, `x${valid}`, await createSession(0)]) {
      state.token = token;
      const response = await get();
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "Unauthorized" });
    }
    state.token = valid;
    vi.stubEnv("DASHBOARD_SESSION_SECRET", "");
    expect((await get()).status).toBe(401);
  });

  it("authenticates signed sessions and never caches readiness", async () => {
    configure();
    state.token = await createSession();
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(getSetupStatus());
  });

  it.each(["?project=other", "?projectId=other", "?project=", "?unknown=value"])(
    "refuses client overrides %s",
    async (query) => {
      configure();
      state.token = await createSession();
      const response = await get(query);
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "Query parameters are not supported" });
    },
  );
});
