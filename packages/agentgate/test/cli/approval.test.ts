import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVAL_REQUEST_TIMEOUT_MS,
  DEFAULT_APPROVAL_TIMEOUT_SECONDS,
  MAX_POLL_RETRY_BACKOFF_MS,
  POLL_INTERVAL_MS,
  resolveApproval,
  validateApiConfig,
} from "../../src/cli/approval.js";
import { evaluateHook, runHook } from "../../src/cli/hook.js";
import { type Action, type Decision } from "../../src/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..", "..");
const repoRoot = resolve(pkgRoot, "..", "..");
const require = createRequire(import.meta.url);

const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const APPROVAL_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const KEY = "synthetic-cli-ask-secret-key-999";

const askAction: Action = {
  tool: "sql",
  input: "DELETE FROM users WHERE id = 1",
  target: "prod-db",
  sessionId: "sess-ask-1",
  user: "ravi",
};

const askDecision: Decision = {
  decision: "ask",
  rule: "prod.approval",
  reason: 'Write to production target "prod-db"',
  risk: "medium",
};

let buildRoot = "";
let builtCli = "";
const servers: http.Server[] = [];
const tempDirs: string[] = [];

function makeTempRepo(timeoutSeconds?: number): string {
  const dir = mkdtempSync(join(tmpdir(), "agentgate-cli-ask-"));
  tempDirs.push(dir);
  const templatePath = join(pkgRoot, "templates", "agentgate.yaml");
  if (timeoutSeconds === undefined) {
    copyFileSync(templatePath, join(dir, "agentgate.yaml"));
  } else {
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    const yaml = readFileSync(templatePath, "utf8").replace(
      /timeout_seconds: \d+/,
      `timeout_seconds: ${timeoutSeconds}`,
    );
    writeFileSync(join(dir, "agentgate.yaml"), yaml);
  }
  return dir;
}

async function startServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ server: http.Server; url: string }> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Expected numeric port");
  return { server, url: `http://127.0.0.1:${addr.port}` };
}

async function getUnboundUrl(): Promise<string> {
  const { server, url } = await startServer((_q, s) => s.end());
  await new Promise<void>((r) => server.close(() => r()));
  return url;
}

function runBuiltCliAsync(
  cwd: string,
  stdinPayload: string,
  envOverrides: Record<string, string | undefined> = {},
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveRun, rejectRun) => {
    const env = { ...process.env };
    delete env.AGENTGATE_API_URL;
    delete env.AGENTGATE_PROJECT_KEY;
    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }

    const child = spawn(process.execPath, [builtCli, "hook"], {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => (stdout += d));
    child.stderr.on("data", (d: string) => (stderr += d));
    child.on("error", rejectRun);
    child.on("close", (code) => resolveRun({ code, stdout, stderr }));
    child.stdin.end(stdinPayload);
  });
}

function makeFakeClock(initialWallMs = 1_700_000_000_000) {
  let monoMs = 10_000;
  let wallMs = initialWallMs;
  return {
    now: () => monoMs,
    wallNow: () => wallMs,
    advance: (ms: number) => {
      monoMs += ms;
      wallMs += ms;
    },
    shiftWallBackward: (ms: number) => {
      wallMs -= ms;
    },
    sleep: async (ms: number) => {
      monoMs += ms;
      wallMs += ms;
    },
  };
}

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("CLI-ASK approval client and hook integration (#31)", () => {
  beforeAll(() => {
    buildRoot = mkdtempSync(join(tmpdir(), "agentgate-ask-build-"));
    const distDir = join(buildRoot, "dist");
    mkdirSync(distDir, { recursive: true });
    symlinkSync(join(repoRoot, "node_modules"), join(buildRoot, "node_modules"), "dir");
    symlinkSync(join(pkgRoot, "templates"), join(buildRoot, "templates"), "dir");
    const tscBin = require.resolve("typescript/bin/tsc");
    execFileSync(
      process.execPath,
      [tscBin, "-p", join(pkgRoot, "tsconfig.json"), "--outDir", distDir],
      { cwd: pkgRoot, stdio: "pipe" },
    );
    builtCli = join(distDir, "cli", "index.js");
  });

  beforeEach(() => {
    vi.stubEnv("AGENTGATE_API_URL", "http://127.0.0.1:4321");
    vi.stubEnv("AGENTGATE_PROJECT_KEY", KEY);
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    while (servers.length > 0) {
      const s = servers.pop()!;
      s.closeAllConnections?.();
      await new Promise<void>((r) => s.close(() => r()));
    }
  });

  afterAll(() => {
    for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
    if (buildRoot) rmSync(buildRoot, { recursive: true, force: true });
  });

  it("exposes documented defaults and validates API URLs strictly", () => {
    expect(POLL_INTERVAL_MS).toBe(1000);
    expect(APPROVAL_REQUEST_TIMEOUT_MS).toBe(5000);
    expect(DEFAULT_APPROVAL_TIMEOUT_SECONDS).toBe(900);
    expect(MAX_POLL_RETRY_BACKOFF_MS).toBe(4000);

    vi.stubEnv("AGENTGATE_API_URL", "");
    expect(validateApiConfig()).toEqual({ configured: false });

    vi.stubEnv("AGENTGATE_API_URL", "https://api.example.com///");
    expect(validateApiConfig()).toEqual({
      configured: true,
      valid: true,
      config: { baseUrl: "https://api.example.com", projectKey: KEY },
    });

    for (const badUrl of [
      "not-a-url",
      "ftp://example.com",
      "file:///etc/passwd",
      "https://user:pass@example.com",
    ]) {
      vi.stubEnv("AGENTGATE_API_URL", badUrl);
      const res = validateApiConfig();
      expect(res.configured).toBe(true);
      expect(res.configured && !res.valid).toBe(true);
    }

    vi.stubEnv("AGENTGATE_API_URL", "https://api.example.com");
    vi.stubEnv("AGENTGATE_PROJECT_KEY", "");
    expect(validateApiConfig()).toEqual({
      configured: true,
      valid: false,
      reason: "missing AGENTGATE_PROJECT_KEY",
    });
  });

  it("returns original ask with zero network calls when AGENTGATE_API_URL is unset and shrinks >16KB UTF-8 payloads", async () => {
    vi.stubEnv("AGENTGATE_API_URL", "");
    const fetchSpy = vi.fn();
    const resUnset = await resolveApproval(askAction, askDecision, {
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(resUnset).toEqual(askDecision);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Multi-byte emoji input (4000 * 4 bytes = 16000 bytes + metadata > 16KB) shrinks cleanly below 16384 bytes
    vi.stubEnv("AGENTGATE_API_URL", "http://127.0.0.1:4321");
    let capturedBody = "";
    const clock = makeFakeClock();
    const d = await resolveApproval({ ...askAction, input: "🚀".repeat(4500) }, askDecision, {
      now: clock.now,
      wallNow: clock.wallNow,
      sleep: clock.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          capturedBody = String(init.body ?? "");
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(clock.wallNow() + 60_000).toISOString(),
          });
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "approved",
          decidedBy: "priya",
          decidedAt: new Date(clock.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(d.decision).toBe("allow");
    expect(Buffer.byteLength(capturedBody, "utf8")).toBeLessThanOrEqual(16 * 1024);
  });

  it.each([
    "https://fixture:placeholder@example.test/",
    "https://example.test/?key=%73k-synthetic012345678901&other=%ZZ",
    "postgresql://fixture:placeholder@example.test/db",
    "https://example.test/?key=sample&token=fixturevalue0123456789012345",
    "https://example.test/?pass%77ord=a%21b",
  ])("omits credential-bearing URLs and untrusted metadata from approvals", async (url) => {
    vi.stubEnv("AGENTGATE_API_URL", "http://127.0.0.1:4321");
    vi.stubEnv("AGENTGATE_PROJECT_KEY", "synthetic-key");
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonRes(400, {}));
    await resolveApproval(
      { ...askAction, target: "private-target-fixture", input: `curl '${url}'` },
      { ...askDecision, reason: `Review ${url}` },
      { fetchFn: fetchFn as typeof fetch },
    );
    const body = String(fetchFn.mock.calls[0]?.[1]?.body ?? "");
    expect(JSON.parse(body).input).toContain("[REDACTED");
    expect(body).not.toContain(url);
    expect(body).not.toContain("private-target-fixture");
  });

  it("sends only independently supplied target context to the reviewer", async () => {
    vi.stubEnv("AGENTGATE_API_URL", "http://127.0.0.1:4321");
    vi.stubEnv("AGENTGATE_PROJECT_KEY", "synthetic-key");
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonRes(400, {}));
    await resolveApproval({ ...askAction, target: "unverified-fixture" }, askDecision, {
      fetchFn,
      verifiedTarget: "configured-db",
    });
    const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body));
    expect(body.target).toBe("configured-db");
  });

  it("ALLOW and BLOCK bypass /api/approvals and use only telemetry reporting", async () => {
    const cwd = makeTempRepo();
    const resolveMock = vi.fn();
    const reportMock = vi.fn().mockResolvedValue(undefined);

    const stdinSpy = vi
      .spyOn(process.stdin, Symbol.asyncIterator)
      .mockImplementation(async function* () {
        yield JSON.stringify({ session_id: "s", tool_name: "Bash", tool_input: { command: "ls" } });
      });
    const outChunks: string[] = [];
    const writeSpy = vi.spyOn(process.stdout, "write").mockImplementation((c) => {
      outChunks.push(String(c));
      return true;
    });
    const origCwd = process.cwd();
    process.chdir(cwd);
    try {
      await runHook(resolveMock, reportMock);
      expect(resolveMock).not.toHaveBeenCalled();
      expect(reportMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput.permissionDecision).toBe("allow");

      outChunks.length = 0;
      reportMock.mockClear();
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "Bash",
          tool_input: { command: "rm -rf /" },
        });
      });
      await runHook(resolveMock, reportMock);
      expect(resolveMock).not.toHaveBeenCalled();
      expect(reportMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput.permissionDecision).toBe("deny");
    } finally {
      process.chdir(origCwd);
      writeSpy.mockRestore();
      stdinSpy.mockRestore();
    }
  });

  it("handles pending -> approved, pending -> denied, and pending -> expired", async () => {
    const clock = makeFakeClock();
    const runSequence = async (finalPoll: unknown) => {
      let pollIdx = 0;
      const calls: Array<{ url: string; method: string }> = [];
      const fetchFn = (async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? "GET" });
        if (init?.method === "POST") {
          const hdrs = init.headers as Record<string, string>;
          expect(hdrs["x-agentgate-key"]).toBe(KEY);
          expect(init.redirect).toBe("manual");
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(clock.wallNow() + 60_000).toISOString(),
          });
        }
        pollIdx++;
        if (pollIdx === 1) {
          return jsonRes(200, {
            id: APPROVAL_ID,
            status: "pending",
            decidedBy: null,
            decidedAt: null,
          });
        }
        return jsonRes(200, finalPoll);
      }) as unknown as typeof fetch;

      const d = await resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 60,
        fetchFn,
        now: clock.now,
        wallNow: clock.wallNow,
        sleep: clock.sleep,
      });
      expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
      expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
      return d;
    };

    const approved = await runSequence({
      id: APPROVAL_ID,
      status: "approved",
      decidedBy: "priya",
      decidedAt: new Date(clock.wallNow()).toISOString(),
    });
    expect(approved.decision).toBe("allow");
    expect(approved.rule).toBe("approval.approved");
    expect(approved.reason).toContain("priya");

    const denied = await runSequence({
      id: APPROVAL_ID,
      status: "denied",
      decidedBy: "sriman",
      decidedAt: new Date(clock.wallNow()).toISOString(),
    });
    expect(denied.decision).toBe("block");
    expect(denied.rule).toBe("approval.denied");
    expect(denied.reason).toContain("sriman");

    const expired = await runSequence({
      id: APPROVAL_ID,
      status: "expired",
      decidedBy: null,
      decidedAt: null,
    });
    expect(expired.decision).toBe("block");
    expect(expired.rule).toBe("approval.expired");
  });

  it("polls with fake timers until default 900s local deadline and returns deny", async () => {
    vi.useFakeTimers();
    let mono = 0;
    const origPerfNow = performance.now.bind(performance);
    vi.spyOn(performance, "now").mockImplementation(() => mono);

    let postCount = 0;
    let getCount = 0;
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        postCount++;
        return jsonRes(201, {
          id: APPROVAL_ID,
          eventId: EVENT_ID,
          status: "pending",
          expiresAt: new Date(Date.now() + 1_200_000).toISOString(),
        });
      }
      getCount++;
      return jsonRes(200, {
        id: APPROVAL_ID,
        status: "pending",
        decidedBy: null,
        decidedAt: null,
      });
    }) as unknown as typeof fetch;

    const promise = resolveApproval(askAction, askDecision, {
      fetchFn,
      sleep: async (ms) => {
        await new Promise<void>((r) => setTimeout(r, ms));
        mono += ms;
      },
    });

    await vi.advanceTimersByTimeAsync(905_000);
    const result = await promise;
    expect(result.decision).toBe("block");
    expect(result.rule).toBe("approval.expired");
    expect(postCount).toBe(1);
    expect(getCount).toBe(899);
    vi.spyOn(performance, "now").mockImplementation(origPerfNow);
  });

  it("enforces earlier of server expiresAt vs local timeout, including POST elapsed time", async () => {
    // 1. Server expiresAt (5s) earlier than local (60s)
    const c1 = makeFakeClock();
    const d1 = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 60,
      now: c1.now,
      wallNow: c1.wallNow,
      sleep: c1.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(c1.wallNow() + 5000).toISOString(),
          });
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "pending",
          decidedBy: null,
          decidedAt: null,
        });
      }) as unknown as typeof fetch,
    });
    expect(d1.rule).toBe("approval.expired");
    expect(c1.now() - 10_000).toBe(5000);

    // 2. Local timeout (4s) earlier than server expiresAt (120s), and POST eats 1.5s
    const c2 = makeFakeClock();
    const d2 = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 4,
      now: c2.now,
      wallNow: c2.wallNow,
      sleep: c2.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          c2.advance(1500);
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(c2.wallNow() + 120_000).toISOString(),
          });
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "pending",
          decidedBy: null,
          decidedAt: null,
        });
      }) as unknown as typeof fetch,
    });
    expect(d2.rule).toBe("approval.expired");
    expect(c2.now() - 10_000).toBe(4000);
  });

  it("returns DENY when POST consumes entire budget, GET aborts at deadline, or approval is late", async () => {
    // POST consumes entire budget -> DENY
    const cPostFull = makeFakeClock();
    const dPostFull = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 2,
      now: cPostFull.now,
      wallNow: cPostFull.wallNow,
      sleep: cPostFull.sleep,
      fetchFn: (async () => {
        cPostFull.advance(2500);
        return jsonRes(201, {
          id: APPROVAL_ID,
          eventId: EVENT_ID,
          status: "pending",
          expiresAt: new Date(cPostFull.wallNow() + 10_000).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(dPostFull.decision).toBe("block");
    expect(dPostFull.rule).toBe("approval.expired");

    // Late approved after GET advances clock past deadline -> DENY
    const cLate = makeFakeClock();
    const dLate = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 3,
      now: cLate.now,
      wallNow: cLate.wallNow,
      sleep: cLate.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(cLate.wallNow() + 3000).toISOString(),
          });
        }
        cLate.advance(3000);
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "approved",
          decidedBy: "priya",
          decidedAt: new Date(cLate.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(dLate.decision).toBe("block");
    expect(dLate.rule).toBe("approval.expired");

    // GET throws/aborts right as overall deadline hits -> DENY (not ASK)
    const cAbortAtDeadline = makeFakeClock();
    const dAbort = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 2,
      now: cAbortAtDeadline.now,
      wallNow: cAbortAtDeadline.wallNow,
      sleep: cAbortAtDeadline.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(cAbortAtDeadline.wallNow() + 2000).toISOString(),
          });
        }
        cAbortAtDeadline.advance(1500);
        throw new Error("aborted at deadline");
      }) as unknown as typeof fetch,
    });
    expect(dAbort.decision).toBe("block");
    expect(dAbort.rule).toBe("approval.expired");
  });

  it("does not extend locked monotonic deadline when wall clock jumps backward", async () => {
    const c = makeFakeClock();
    let polls = 0;
    const d = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 60,
      now: c.now,
      wallNow: c.wallNow,
      sleep: c.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(c.wallNow() + 3000).toISOString(),
          });
        }
        polls++;
        if (polls === 1) c.shiftWallBackward(600_000); // 10 minutes backward
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "pending",
          decidedBy: null,
          decidedAt: null,
        });
      }) as unknown as typeof fetch,
    });
    expect(d.decision).toBe("block");
    expect(d.rule).toBe("approval.expired");
    expect(polls).toBe(2);
  });

  it("handles HTTP 502 retained approval vs invalid 502 vs expired 502 without retrying POST", async () => {
    const clock = makeFakeClock();
    const errs: string[] = [];
    let posts = 0;

    // Valid 502 -> polls same ID and allows on approval
    const ok502 = await resolveApproval(askAction, askDecision, {
      now: clock.now,
      wallNow: clock.wallNow,
      sleep: clock.sleep,
      stderr: (m) => errs.push(m),
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          posts++;
          return jsonRes(502, {
            error: "failed to notify slack",
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(clock.wallNow() + 30_000).toISOString(),
          });
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "approved",
          decidedBy: "priya",
          decidedAt: new Date(clock.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(posts).toBe(1);
    expect(ok502.decision).toBe("allow");
    expect(errs.some((e) => e.includes("HTTP 502"))).toBe(true);

    // 502 with invalid eventId -> fails closed to ask without retry
    let badPosts = 0;
    const bad502 = await resolveApproval(askAction, askDecision, {
      stderr: () => {},
      fetchFn: (async () => {
        badPosts++;
        return jsonRes(502, {
          error: "bad slack",
          id: APPROVAL_ID,
          eventId: "not-a-uuid",
          status: "pending",
          expiresAt: new Date(Date.now() + 30_000).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(badPosts).toBe(1);
    expect(bad502.decision).toBe("ask");

    // 502 with already-expired expiresAt -> returns deny
    const exp502 = await resolveApproval(askAction, askDecision, {
      stderr: () => {},
      fetchFn: (async () =>
        jsonRes(502, {
          error: "bad slack",
          id: APPROVAL_ID,
          eventId: EVENT_ID,
          status: "pending",
          expiresAt: new Date(Date.now() - 5000).toISOString(),
        })) as unknown as typeof fetch,
    });
    expect(exp502.decision).toBe("block");
    expect(exp502.rule).toBe("approval.expired");
  });

  it("preserves ASK on pre-ID POST failures and fails closed with DENY on malformed, mismatched, or invalid GET responses", async () => {
    const c = makeFakeClock();
    const cases: Array<{
      label: string;
      expected: "ask" | "block";
      expectedRule?: string;
      fn: typeof fetch;
    }> = [
      {
        label: "POST 401 auth",
        expected: "ask",
        fn: (async () => jsonRes(401, { error: "unauthorized" })) as unknown as typeof fetch,
      },
      {
        label: "POST redirect 302",
        expected: "ask",
        fn: (async () =>
          new Response("", {
            status: 302,
            headers: { location: "https://evil.example/steal" },
          })) as unknown as typeof fetch,
      },
      {
        label: "POST malformed JSON",
        expected: "ask",
        fn: (async () => new Response("{bad", { status: 201 })) as unknown as typeof fetch,
      },
      {
        label: "POST invalid expiresAt",
        expected: "ask",
        fn: (async () =>
          jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: "not-a-date",
          })) as unknown as typeof fetch,
      },
      {
        label: "GET mismatched id",
        expected: "block",
        expectedRule: "approval.error",
        fn: (async (_u: string, i?: RequestInit) =>
          i?.method === "POST"
            ? jsonRes(201, {
                id: APPROVAL_ID,
                eventId: EVENT_ID,
                status: "pending",
                expiresAt: new Date(c.wallNow() + 60_000).toISOString(),
              })
            : jsonRes(200, {
                id: OTHER_ID,
                status: "approved",
                decidedBy: "priya",
                decidedAt: null,
              })) as unknown as typeof fetch,
      },
      {
        label: "GET unknown status",
        expected: "block",
        expectedRule: "approval.error",
        fn: (async (_u: string, i?: RequestInit) =>
          i?.method === "POST"
            ? jsonRes(201, {
                id: APPROVAL_ID,
                eventId: EVENT_ID,
                status: "pending",
                expiresAt: new Date(c.wallNow() + 60_000).toISOString(),
              })
            : jsonRes(200, {
                id: APPROVAL_ID,
                status: "auto-approved",
                decidedBy: null,
                decidedAt: null,
              })) as unknown as typeof fetch,
      },
      {
        label: "GET invalid decidedAt / pending decidedBy",
        expected: "block",
        expectedRule: "approval.error",
        fn: (async (_u: string, i?: RequestInit) =>
          i?.method === "POST"
            ? jsonRes(201, {
                id: APPROVAL_ID,
                eventId: EVENT_ID,
                status: "pending",
                expiresAt: new Date(c.wallNow() + 60_000).toISOString(),
              })
            : jsonRes(200, {
                id: APPROVAL_ID,
                status: "approved",
                decidedBy: 123,
                decidedAt: "bad-date",
              })) as unknown as typeof fetch,
      },
    ];

    for (const tc of cases) {
      const stderrLines: string[] = [];
      let postCalls = 0;
      const wrappedFetch = (async (u: string, i?: RequestInit) => {
        if (i?.method === "POST") postCalls++;
        return tc.fn(u, i);
      }) as unknown as typeof fetch;

      const d = await resolveApproval(askAction, askDecision, {
        fetchFn: wrappedFetch,
        now: c.now,
        wallNow: c.wallNow,
        sleep: c.sleep,
        stderr: (l) => stderrLines.push(l),
      });
      expect(d.decision, tc.label).toBe(tc.expected);
      if (tc.expectedRule) expect(d.rule, tc.label).toBe(tc.expectedRule);
      expect(postCalls, tc.label).toBe(1);
      expect(stderrLines.join("\n"), tc.label).not.toContain(KEY);
    }
  });

  it("aborts slow-drip response bodies cleanly under request timeout using real loopback HTTP", async () => {
    let bodyTimer: ReturnType<typeof setTimeout> | undefined;
    const { url } = await startServer((req, res) => {
      req.resume();
      res.statusCode = 201;
      res.setHeader("content-type", "application/json");
      res.write('{"id":'); // Start headers/body then stall forever
      bodyTimer = setTimeout(() => res.end(), 5000);
      res.on("close", () => {
        if (bodyTimer) clearTimeout(bodyTimer);
      });
    });

    vi.stubEnv("AGENTGATE_API_URL", url);
    const stderrLines: string[] = [];
    const d = await resolveApproval(askAction, askDecision, {
      requestTimeoutMs: 80,
      policyTimeoutSeconds: 5,
      stderr: (l) => stderrLines.push(l),
    });
    if (bodyTimer) clearTimeout(bodyTimer);
    expect(d.decision).toBe("ask");
    expect(stderrLines.join("\n")).not.toContain(KEY);
  });

  it("skips sendEvent on uncertain POST failure, skips unknown prod MCP tools, and catches unexpected resolver errors", async () => {
    const cwd = makeTempRepo();
    const reportMock = vi.fn().mockResolvedValue(undefined);
    const failingResolve = vi.fn().mockRejectedValue(new Error("boom-inside-resolver"));
    const outChunks: string[] = [];
    const errChunks: string[] = [];

    const origCwd = process.cwd();
    process.chdir(cwd);
    const outSpy = vi.spyOn(process.stdout, "write").mockImplementation((c) => {
      outChunks.push(String(c));
      return true;
    });
    const errSpy = vi.spyOn(process.stderr, "write").mockImplementation((c) => {
      errChunks.push(String(c));
      return true;
    });
    const stdinSpy = vi.spyOn(process.stdin, Symbol.asyncIterator);

    try {
      // 1. Unexpected resolver throw still emits one safe ask without sendEvent
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DELETE FROM users WHERE id = 1" },
        });
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).toHaveBeenCalledTimes(1);
      expect(reportMock).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput.permissionDecision).toBe("ask");
      expect(errChunks.join("")).toContain("approval resolution error");
      expect(errChunks.join("")).not.toContain("boom-inside-resolver");

      // 2. Unknown production MCP tool (action === null, non-DB target) skips /api/approvals
      const { readFileSync } = require("node:fs") as typeof import("node:fs");
      const currentYaml = readFileSync(join(cwd, "agentgate.yaml"), "utf8").replace(
        "  - prod-db",
        "  - prod-db\n  - prod-api",
      );
      writeFileSync(join(cwd, "agentgate.yaml"), currentYaml);
      outChunks.length = 0;
      failingResolve.mockClear();
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "mcp__prod-api__unknown_tool",
          tool_input: {},
        });
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).not.toHaveBeenCalled();
      const unknownOut = JSON.parse(outChunks.join(""));
      expect(unknownOut.hookSpecificOutput.permissionDecision).toBe("ask");
      expect(unknownOut.hookSpecificOutput.permissionDecisionReason).toContain(
        "[prod.unknown-tool]",
      );

      // A tool-supplied production destination is not enough for Slack approval.
      outChunks.length = 0;
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "Bash",
          tool_input: { command: "printf review", target: "prod-db" },
        });
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput).toMatchObject({
        permissionDecision: "ask",
        permissionDecisionReason: expect.stringContaining("Destination is not verified"),
      });

      // A different winning ASK cannot hide a production destination.
      outChunks.length = 0;
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "Bash",
          tool_input: { command: `psql -h prod-db -c 'DROP INDEX fixture'`, target: "staging" },
        });
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput.permissionDecision).toBe("ask");

      outChunks.length = 0;
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: `UPDATE fixture SET value = '${"x".repeat(500)}' WHERE id = 1` },
        });
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput).toMatchObject({
        permissionDecision: "ask",
        permissionDecisionReason: expect.stringContaining("full action cannot be shown"),
      });

      outChunks.length = 0;
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s",
          tool_name: "mcp__prod-db__query",
          tool_input: {
            sql: "UPDATE fixture SET value = 2 WHERE id = 1",
            project: "other-fixture",
          },
        });
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput).toMatchObject({
        permissionDecision: "ask",
        permissionDecisionReason: expect.stringContaining("full action cannot be shown"),
      });

      // 3. agentgate.error (invalid JSON) skips /api/approvals
      outChunks.length = 0;
      stdinSpy.mockImplementation(async function* () {
        yield "{broken";
      });
      await runHook(failingResolve, reportMock);
      expect(failingResolve).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput.permissionDecisionReason).toContain(
        "[agentgate.error]",
      );

      // Verify evaluateHook exposes approvalTimeoutSeconds cleanly
      const evalRes = evaluateHook(
        JSON.stringify({
          session_id: "s",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DELETE FROM users WHERE id = 1" },
        }),
      );
      expect(evalRes.approvalTimeoutSeconds).toBe(900);
    } finally {
      process.chdir(origCwd);
      outSpy.mockRestore();
      errSpy.mockRestore();
      stdinSpy.mockRestore();
    }
  });

  const query = "mcp__prod-db__query";
  const write = "ALTER TABLE fixture ADD COLUMN label text";
  const dropIndex = "DROP INDEX fixture_idx";
  const unparsed = "UNVERIFIED FIXTURE";
  it.each([
    [query, { sql: write }, "prod.approval", true],
    [query, { sql: dropIndex }, "sql.drop-index-prod", true],
    ["Bash", { command: `psql -h prod-db -c "${write}"` }, "prod.approval", false],
    ["Bash", { command: `psql -h prod-db -c "${dropIndex}"` }, "sql.drop-index-prod", false],
    ["Bash", { command: "psql -f fixture.sql" }, "sql.unverified", false],
    [query, {}, "prod.unreadable-input", false],
    [query, { sql: write, query: unparsed }, "sql.unparsed", false],
    [query, { sql: unparsed, query: write }, "sql.unparsed", false],
  ] as const)(
    "routes %s %j (%s) to remote approval only when eligible",
    async (tool_name, tool_input, rule, remote) => {
      const cwd = process.cwd();
      const resolveMock = vi.fn(async (_action: Action, decision: Decision) => ({
        ...decision,
        decision: "allow" as const,
      }));
      const reportMock = vi.fn().mockResolvedValue(undefined);
      const out: string[] = [];
      vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        out.push(String(chunk));
        return true;
      });
      vi.spyOn(process.stdin, Symbol.asyncIterator).mockImplementation(async function* () {
        yield JSON.stringify({ tool_name, tool_input });
      });
      try {
        process.chdir(makeTempRepo());
        await runHook(resolveMock, reportMock);
      } finally {
        process.chdir(cwd);
      }
      expect(resolveMock).toHaveBeenCalledTimes(remote ? 1 : 0);
      expect(reportMock).toHaveBeenCalledTimes(remote ? 0 : 1);
      expect(JSON.parse(out.join("")).hookSpecificOutput).toMatchObject({
        permissionDecision: remote ? "allow" : "ask",
        permissionDecisionReason: expect.stringContaining(`[${rule}]`),
      });
    },
  );

  it("built CLI subprocess runs all 10 simulated PreToolUse end-to-end scenarios cleanly", async () => {
    let mode: "approve" | "deny" | "expire" | "always-pending" | "502-approve" | "500-fail" =
      "approve";
    let postApprovalsCount = 0;
    let postEventsCount = 0;
    let pollCount = 0;

    const { url } = await startServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        if (req.url === "/api/events" && req.method === "POST") {
          postEventsCount++;
          res.statusCode = 201;
          res.end(JSON.stringify({ id: "evt-1" }));
          return;
        }
        if (req.url === "/api/approvals" && req.method === "POST") {
          postApprovalsCount++;
          pollCount = 0;
          if (mode === "500-fail") {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: "db down" }));
            return;
          }
          const body = {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          };
          res.statusCode = mode === "502-approve" ? 502 : 201;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(mode === "502-approve" ? { error: "slack fail", ...body } : body));
          return;
        }
        if (req.url === `/api/approvals/${APPROVAL_ID}` && req.method === "GET") {
          pollCount++;
          res.statusCode = 200;
          res.setHeader("content-type", "application/json");
          if (pollCount === 1 || mode === "always-pending") {
            res.end(
              JSON.stringify({
                id: APPROVAL_ID,
                status: "pending",
                decidedBy: null,
                decidedAt: null,
              }),
            );
            return;
          }
          if (mode === "approve" || mode === "502-approve") {
            res.end(
              JSON.stringify({
                id: APPROVAL_ID,
                status: "approved",
                decidedBy: "priya",
                decidedAt: new Date().toISOString(),
              }),
            );
            return;
          }
          if (mode === "deny") {
            res.end(
              JSON.stringify({
                id: APPROVAL_ID,
                status: "denied",
                decidedBy: "sriman",
                decidedAt: new Date().toISOString(),
              }),
            );
            return;
          }
          res.end(
            JSON.stringify({
              id: APPROVAL_ID,
              status: "expired",
              decidedBy: null,
              decidedAt: null,
            }),
          );
          return;
        }
        res.statusCode = 404;
        res.end();
      });
    });

    const cwd = makeTempRepo(3); // 3s policy timeout for fast local timeout test
    const env = { AGENTGATE_API_URL: url, AGENTGATE_PROJECT_KEY: KEY };
    const bashSafe = JSON.stringify({
      session_id: "s1",
      tool_name: "Bash",
      tool_input: { command: "ls -la" },
    });
    const bashBlock = JSON.stringify({
      session_id: "s1",
      tool_name: "Bash",
      tool_input: { command: "rm -rf ./tmp" },
    });
    const sqlSafe = JSON.stringify({
      session_id: "s1",
      tool_name: "mcp__prod-db__query",
      tool_input: { sql: "SELECT count(*) FROM users" },
    });
    const sqlAsk = JSON.stringify({
      session_id: "s1",
      tool_name: "mcp__prod-db__query",
      tool_input: { sql: "DELETE FROM users WHERE id = 1" },
    });

    // 1-3: Bash allow, Bash deny, SQL allow (0 approval calls)
    for (const [payload, expected] of [
      [bashSafe, "allow"],
      [bashBlock, "deny"],
      [sqlSafe, "allow"],
    ] as const) {
      const r = await runBuiltCliAsync(cwd, payload, env);
      expect(r.code).toBe(0);
      expect(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision).toBe(expected);
      expect(r.stderr).not.toContain(KEY);
    }
    expect(postApprovalsCount).toBe(0);
    expect(postEventsCount).toBe(3);

    // 4-6 & 9: pending -> approved, denied, expired, valid 502 -> approved
    for (const [m, expected] of [
      ["approve", "allow"],
      ["deny", "deny"],
      ["expire", "deny"],
      ["502-approve", "allow"],
    ] as const) {
      mode = m;
      const evBefore = postEventsCount;
      const apBefore = postApprovalsCount;
      const r = await runBuiltCliAsync(cwd, sqlAsk, env);
      expect(r.code).toBe(0);
      expect(postApprovalsCount - apBefore).toBe(1);
      expect(postEventsCount).toBe(evBefore); // Zero duplicate /api/events calls
      const out = JSON.parse(r.stdout);
      expect(out.hookSpecificOutput.permissionDecision).toBe(expected);
      expect(r.stderr).not.toContain(KEY);
    }

    // 7: Local timeout (policy timeout_seconds=3, server always pending) -> deny
    mode = "always-pending";
    const timeoutRes = await runBuiltCliAsync(cwd, sqlAsk, env);
    expect(timeoutRes.code).toBe(0);
    expect(JSON.parse(timeoutRes.stdout).hookSpecificOutput.permissionDecision).toBe("deny");

    // 8: API unavailable -> ask (stderr logged, stdout valid single JSON, no secrets)
    const deadUrl = await getUnboundUrl();
    const downRes = await runBuiltCliAsync(cwd, sqlAsk, {
      AGENTGATE_API_URL: deadUrl,
      AGENTGATE_PROJECT_KEY: KEY,
    });
    expect(downRes.code).toBe(0);
    expect(JSON.parse(downRes.stdout).hookSpecificOutput.permissionDecision).toBe("ask");
    expect(downRes.stderr).not.toContain(KEY);

    // 8b: POST 500 failure -> single attempt, zero duplicate telemetry, falls back to ask
    mode = "500-fail";
    const evBefore500 = postEventsCount;
    const apBefore500 = postApprovalsCount;
    const err500Res = await runBuiltCliAsync(cwd, sqlAsk, env);
    expect(err500Res.code).toBe(0);
    expect(postApprovalsCount - apBefore500).toBe(1);
    expect(postEventsCount).toBe(evBefore500);
    expect(JSON.parse(err500Res.stdout).hookSpecificOutput.permissionDecision).toBe("ask");

    // 10: Malformed stdin -> agentgate.error ask (never calls /api/approvals)
    const apBeforeErr = postApprovalsCount;
    const badRes = await runBuiltCliAsync(cwd, "{bad-json", env);
    expect(badRes.code).toBe(0);
    expect(postApprovalsCount).toBe(apBeforeErr);
    expect(JSON.parse(badRes.stdout).hookSpecificOutput.permissionDecisionReason).toContain(
      "[agentgate.error]",
    );
  }, 30000);

  it("recovers from single GET timeout and single network failure to return ALLOW/DENY, and survives >3 consecutive GET failures without premature ASK", async () => {
    // 1. One GET timeout -> approved -> ALLOW (1 POST only)
    const c1 = makeFakeClock();
    const sleeps1: number[] = [];
    let posts1 = 0;
    let gets1 = 0;
    const d1 = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 30,
      now: c1.now,
      wallNow: c1.wallNow,
      sleep: async (ms) => {
        sleeps1.push(ms);
        await c1.sleep(ms);
      },
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          posts1++;
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(c1.wallNow() + 30_000).toISOString(),
          });
        }
        gets1++;
        if (gets1 === 1) {
          c1.advance(5000);
          throw new Error("request timeout");
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "approved",
          decidedBy: "abhinivesh.s.s76",
          decidedAt: new Date(c1.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(d1.decision).toBe("allow");
    expect(d1.rule).toBe("approval.approved");
    expect(posts1).toBe(1);
    expect(gets1).toBe(2);
    expect(sleeps1).toEqual([1000, 1000]);

    // 2. One GET network failure -> denied -> DENY (1 POST only)
    const cNet = makeFakeClock();
    let netPosts = 0;
    let netGets = 0;
    const dNet = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 30,
      now: cNet.now,
      wallNow: cNet.wallNow,
      sleep: cNet.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          netPosts++;
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(cNet.wallNow() + 30_000).toISOString(),
          });
        }
        netGets++;
        if (netGets === 1) throw new TypeError("fetch failed");
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "denied",
          decidedBy: "sriman",
          decidedAt: new Date(cNet.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(dNet.decision).toBe("block");
    expect(dNet.rule).toBe("approval.denied");
    expect(netPosts).toBe(1);
    expect(netGets).toBe(2);

    // 3. >3 consecutive GET failures (5 failures in a row) do NOT return premature ASK; poll #6 recovers to ALLOW, and pending resets backoff
    const c2 = makeFakeClock();
    const sleeps2: number[] = [];
    let posts2 = 0;
    let gets2 = 0;
    const d2 = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 60,
      now: c2.now,
      wallNow: c2.wallNow,
      sleep: async (ms) => {
        sleeps2.push(ms);
        await c2.sleep(ms);
      },
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          posts2++;
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(c2.wallNow() + 60_000).toISOString(),
          });
        }
        gets2++;
        if (gets2 === 1) throw new TypeError("fetch failed");
        if (gets2 === 2) throw Object.assign(new Error("socket reset"), { code: "ECONNRESET" });
        if (gets2 === 3) {
          throw Object.assign(new Error("connect timeout"), {
            cause: { code: "UND_ERR_CONNECT_TIMEOUT" },
          });
        }
        if (gets2 === 4) throw new DOMException("Timed out", "TimeoutError");
        if (gets2 === 5) return jsonRes(503, { error: "upstream unavailable" });
        if (gets2 === 6) {
          return jsonRes(200, {
            id: APPROVAL_ID,
            status: "pending",
            decidedBy: null,
            decidedAt: null,
          });
        }
        if (gets2 === 7) throw new Error("request timeout");
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "approved",
          decidedBy: "priya",
          decidedAt: new Date(c2.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(d2.decision).toBe("allow");
    expect(posts2).toBe(1);
    expect(gets2).toBe(8);
    // Initial 1s, bounded exponential backoff (1s, 2s, 4s, 4s, 4s), reset to 1s after pending, then 1s after #7 timeout
    expect(sleeps2).toEqual([1000, 1000, 2000, 4000, 4000, 4000, 1000, 1000]);
  });

  it("retries transient HTTP 408/429/5xx statuses, honors valid Retry-After without exceeding deadline, and recovers to deny", async () => {
    for (const status of [408, 500, 502, 503, 504]) {
      const c = makeFakeClock();
      let gets = 0;
      const d = await resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 30,
        now: c.now,
        wallNow: c.wallNow,
        sleep: c.sleep,
        fetchFn: (async (_u: string, init?: RequestInit) => {
          if (init?.method === "POST") {
            return jsonRes(201, {
              id: APPROVAL_ID,
              eventId: EVENT_ID,
              status: "pending",
              expiresAt: new Date(c.wallNow() + 30_000).toISOString(),
            });
          }
          gets++;
          if (gets <= 4) return jsonRes(status, { error: "transient" });
          return jsonRes(200, {
            id: APPROVAL_ID,
            status: "denied",
            decidedBy: "sriman",
            decidedAt: new Date(c.wallNow()).toISOString(),
          });
        }) as unknown as typeof fetch,
      });
      expect(d.decision, `HTTP ${status}`).toBe("block");
      expect(d.rule, `HTTP ${status}`).toBe("approval.denied");
      expect(d.reason, `HTTP ${status}`).toContain("sriman");
      expect(gets, `HTTP ${status}`).toBe(5);
    }

    // 429 with numeric Retry-After: 3 -> sleeps 3000ms and recovers to deny
    const c429 = makeFakeClock();
    const sleeps429: number[] = [];
    let gets429 = 0;
    const d429 = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 30,
      now: c429.now,
      wallNow: c429.wallNow,
      sleep: async (ms) => {
        sleeps429.push(ms);
        await c429.sleep(ms);
      },
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(c429.wallNow() + 30_000).toISOString(),
          });
        }
        gets429++;
        if (gets429 === 1) {
          return new Response(JSON.stringify({ error: "rate limited" }), {
            status: 429,
            headers: { "content-type": "application/json", "retry-after": "3" },
          });
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "denied",
          decidedBy: "sriman",
          decidedAt: new Date(c429.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(d429.decision).toBe("block");
    expect(d429.rule).toBe("approval.denied");
    expect(sleeps429).toEqual([1000, 3000]);

    // 429 with HTTP-date Retry-After (+4s) and invalid Retry-After fallback
    const cDate = makeFakeClock();
    const sleepsDate: number[] = [];
    let getsDate = 0;
    const dDate = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 30,
      now: cDate.now,
      wallNow: cDate.wallNow,
      sleep: async (ms) => {
        sleepsDate.push(ms);
        await cDate.sleep(ms);
      },
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(cDate.wallNow() + 30_000).toISOString(),
          });
        }
        getsDate++;
        if (getsDate === 1) {
          return new Response("slow down", {
            status: 429,
            headers: { "retry-after": new Date(cDate.wallNow() + 4000).toUTCString() },
          });
        }
        if (getsDate === 2) {
          return new Response("slow down", {
            status: 429,
            headers: { "retry-after": "not-valid" },
          });
        }
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "denied",
          decidedBy: "abhinivesh",
          decidedAt: new Date(cDate.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(dDate.decision).toBe("block");
    expect(dDate.rule).toBe("approval.denied");
    expect(sleepsDate).toEqual([1000, 4000, 2000]);

    // 429 with Retry-After: 300 exceeds 4s budget -> clamped to original deadline -> DENY (expired)
    const cClamp = makeFakeClock();
    const sleepsClamp: number[] = [];
    const dClamp = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 4,
      now: cClamp.now,
      wallNow: cClamp.wallNow,
      sleep: async (ms) => {
        sleepsClamp.push(ms);
        await cClamp.sleep(ms);
      },
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(cClamp.wallNow() + 4000).toISOString(),
          });
        }
        return new Response("rate limited", {
          status: 429,
          headers: { "retry-after": "300" },
        });
      }) as unknown as typeof fetch,
    });
    expect(dClamp.decision).toBe("block");
    expect(dClamp.rule).toBe("approval.expired");
    expect(sleepsClamp).toEqual([1000, 3000]);
    expect(cClamp.now() - 10_000).toBe(4000);
  });

  it("polls continuously through transient GET failures until the original deadline -> DENY, and rejects late approval", async () => {
    // 1. Fake timers: 120s run where poll ~95 suffers 5s request timeout -> recovers and expires at 120s (DENY)
    vi.useFakeTimers();
    let mono = 0;
    const origPerfNow = performance.now.bind(performance);
    const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => mono);
    try {
      let posts = 0;
      let gets = 0;
      const promise = resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 120,
        fetchFn: (async (_u: string, init?: RequestInit) => {
          if (init?.method === "POST") {
            posts++;
            return jsonRes(201, {
              id: APPROVAL_ID,
              eventId: EVENT_ID,
              status: "pending",
              expiresAt: new Date(Date.now() + 120_000).toISOString(),
            });
          }
          gets++;
          if (gets === 95) {
            mono += 5000;
            throw new Error("request timeout");
          }
          return jsonRes(200, {
            id: APPROVAL_ID,
            status: "pending",
            decidedBy: null,
            decidedAt: null,
          });
        }) as unknown as typeof fetch,
        sleep: async (ms) => {
          await new Promise<void>((r) => setTimeout(r, ms));
          mono += ms;
        },
      });

      await vi.advanceTimersByTimeAsync(125_000);
      const result = await promise;
      expect(result.decision).toBe("block");
      expect(result.rule).toBe("approval.expired");
      expect(posts).toBe(1);
      expect(mono).toBe(120_000);

      // 2. Fake timers: continuous GET 500 / network / timeout failures from poll #1 until 120s deadline -> DENY (never premature ASK)
      mono = 0;
      let contPosts = 0;
      let contGets = 0;
      const continuousPromise = resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 120,
        fetchFn: (async (_u: string, init?: RequestInit) => {
          if (init?.method === "POST") {
            contPosts++;
            return jsonRes(201, {
              id: APPROVAL_ID,
              eventId: EVENT_ID,
              status: "pending",
              expiresAt: new Date(Date.now() + 120_000).toISOString(),
            });
          }
          contGets++;
          if (contGets % 3 === 1) return jsonRes(500, { error: `leaked ${KEY}` });
          if (contGets % 3 === 2) throw new TypeError("fetch failed");
          throw new Error("request timeout");
        }) as unknown as typeof fetch,
        sleep: async (ms) => {
          await new Promise<void>((r) => setTimeout(r, ms));
          mono += ms;
        },
      });

      await vi.advanceTimersByTimeAsync(125_000);
      const contResult = await continuousPromise;
      expect(contResult.decision).toBe("block");
      expect(contResult.rule).toBe("approval.expired");
      expect(contPosts).toBe(1);
      expect(contGets).toBeGreaterThan(20);
      expect(mono).toBe(120_000);
    } finally {
      perfSpy.mockImplementation(origPerfNow);
      vi.useRealTimers();
    }

    // 3. Transient retry succeeded only at/after deadline with "approved" -> late approval rejected (expired DENY)
    const cLate = makeFakeClock();
    let lateGets = 0;
    const dLate = await resolveApproval(askAction, askDecision, {
      policyTimeoutSeconds: 5,
      now: cLate.now,
      wallNow: cLate.wallNow,
      sleep: cLate.sleep,
      fetchFn: (async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return jsonRes(201, {
            id: APPROVAL_ID,
            eventId: EVENT_ID,
            status: "pending",
            expiresAt: new Date(cLate.wallNow() + 5000).toISOString(),
          });
        }
        lateGets++;
        if (lateGets === 1) return jsonRes(503, { error: "busy" });
        cLate.advance(3500); // crosses 5000ms deadline while reading poll 2
        return jsonRes(200, {
          id: APPROVAL_ID,
          status: "approved",
          decidedBy: "priya",
          decidedAt: new Date(cLate.wallNow()).toISOString(),
        });
      }) as unknown as typeof fetch,
    });
    expect(dLate.decision).toBe("block");
    expect(dLate.rule).toBe("approval.expired");
  });

  it("preserves initial POST ASK fallback without retry, fails closed (DENY) on non-retryable post-POST GET responses, and emits compatible hook JSON", async () => {
    // 1. Initial POST failure (network / 500 / timeout) -> 1 attempt only, preserves local ASK, redacts key
    for (const postErr of [
      () => {
        throw new Error(`request timeout (${KEY})`);
      },
      () => {
        throw new TypeError("fetch failed");
      },
      () => jsonRes(500, { error: "server down" }),
    ]) {
      const cPost = makeFakeClock();
      let posts = 0;
      let gets = 0;
      const errs: string[] = [];
      const d = await resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 60,
        now: cPost.now,
        wallNow: cPost.wallNow,
        sleep: cPost.sleep,
        stderr: (m) => errs.push(m),
        fetchFn: (async (_u: string, init?: RequestInit) => {
          if (init?.method === "POST") {
            posts++;
            return postErr();
          }
          gets++;
          return jsonRes(200, {});
        }) as unknown as typeof fetch,
      });
      expect(d).toEqual(askDecision);
      expect(posts).toBe(1);
      expect(gets).toBe(0);
      expect(errs.length).toBeGreaterThan(0);
      expect(errs.join("\n")).not.toContain(KEY);
    }

    // 2. Every non-retryable GET response after approval ID creation (201 or retained 502) -> DENY (approval.error), 0 retries, sanitized reason/stderr
    const nonRetryableCases: Array<{
      label: string;
      postStatus?: 201 | 502;
      expectedReasonPart: string;
      getFn: () => Response;
    }> = [
      {
        label: "GET 401",
        expectedReasonPart: "HTTP 401",
        getFn: () => jsonRes(401, { error: `unauthorized ${KEY}` }),
      },
      {
        label: "GET 403",
        expectedReasonPart: "HTTP 403",
        getFn: () => jsonRes(403, { error: "forbidden" }),
      },
      {
        label: "GET 404",
        expectedReasonPart: "HTTP 404",
        getFn: () => jsonRes(404, { error: "not found" }),
      },
      {
        label: "GET 302 redirect",
        expectedReasonPart: "redirect (302)",
        getFn: () =>
          new Response("", {
            status: 302,
            headers: { location: "https://evil.example/steal?token=SECRET_BODY" },
          }),
      },
      {
        label: "GET invalid JSON",
        expectedReasonPart: "invalid JSON",
        getFn: () => new Response("{not-json SECRET_BODY", { status: 200 }),
      },
      {
        label: "GET invalid schema (pending with decidedBy)",
        expectedReasonPart: "invalid response schema",
        getFn: () =>
          jsonRes(200, {
            id: APPROVAL_ID,
            status: "pending",
            decidedBy: "evil-user",
            decidedAt: null,
          }),
      },
      {
        label: "GET mismatched approval ID",
        expectedReasonPart: "mismatched approval ID",
        getFn: () =>
          jsonRes(200, {
            id: OTHER_ID,
            status: "approved",
            decidedBy: "priya",
            decidedAt: null,
          }),
      },
      {
        label: "GET unsupported status",
        expectedReasonPart: "unsupported approval status",
        getFn: () =>
          jsonRes(200, {
            id: APPROVAL_ID,
            status: "bypassed",
            decidedBy: null,
            decidedAt: null,
          }),
      },
      {
        label: "GET unexpected runtime TypeError",
        expectedReasonPart: "Cannot read",
        getFn: () => {
          throw new TypeError(`Cannot read property (${KEY})`);
        },
      },
      {
        label: "POST 502 retained ID then GET 401",
        postStatus: 502,
        expectedReasonPart: "HTTP 401",
        getFn: () => jsonRes(401, { error: "unauthorized" }),
      },
    ];

    for (const tc of nonRetryableCases) {
      const c = makeFakeClock();
      let pCount = 0;
      let gCount = 0;
      const requestedUrls: string[] = [];
      const redirectModes: Array<RequestRedirect | undefined> = [];
      const errs: string[] = [];
      const d = await resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 60,
        now: c.now,
        wallNow: c.wallNow,
        sleep: c.sleep,
        stderr: (m) => errs.push(m),
        fetchFn: (async (u: string, init?: RequestInit) => {
          requestedUrls.push(u);
          redirectModes.push(init?.redirect);
          if (init?.method === "POST") {
            pCount++;
            return jsonRes(tc.postStatus ?? 201, {
              id: APPROVAL_ID,
              eventId: EVENT_ID,
              status: "pending",
              expiresAt: new Date(c.wallNow() + 60_000).toISOString(),
            });
          }
          gCount++;
          return tc.getFn();
        }) as unknown as typeof fetch,
      });
      expect(d.decision, tc.label).toBe("block");
      expect(d.rule, tc.label).toBe("approval.error");
      expect(d.reason, tc.label).toContain(tc.expectedReasonPart);
      expect(d.reason, tc.label).not.toContain("SECRET_BODY");
      expect(d.reason, tc.label).not.toContain(KEY);
      expect(d.reason, tc.label).not.toContain("evil.example");
      expect(pCount, tc.label).toBe(1);
      expect(gCount, tc.label).toBe(1);
      expect(redirectModes, tc.label).toEqual(["manual", "manual"]);
      expect(
        requestedUrls.some((u) => u.includes("evil.example")),
        tc.label,
      ).toBe(false);
      expect(errs.join("\n"), tc.label).toContain("failing closed");
      expect(errs.join("\n"), tc.label).not.toContain(KEY);
      expect(errs.join("\n"), tc.label).not.toContain("SECRET_BODY");
    }

    // Known auth errors must deny even when reading the body would fail.
    for (const status of [401, 403]) {
      const c = makeFakeClock();
      const response = new Response("", { status });
      const readBody = vi.spyOn(response, "text").mockRejectedValue(new TypeError("network error"));
      const poll = vi.fn().mockResolvedValue(response);
      const result = await resolveApproval(askAction, askDecision, {
        policyTimeoutSeconds: 10,
        now: c.now,
        wallNow: c.wallNow,
        sleep: c.sleep,
        stderr: () => undefined,
        fetchFn: (async (_url, init) =>
          init?.method === "POST"
            ? jsonRes(201, {
                id: APPROVAL_ID,
                eventId: EVENT_ID,
                status: "pending",
                expiresAt: new Date(c.wallNow() + 10_000).toISOString(),
              })
            : poll()) satisfies typeof fetch,
      });
      expect(result).toMatchObject({
        decision: "block",
        rule: "approval.error",
        reason: expect.stringContaining(`HTTP ${status}`),
      });
      expect(poll).toHaveBeenCalledTimes(1);
      expect(readBody).not.toHaveBeenCalled();
    }

    // 3. runHook -> resolveApproval retry recovery & post-POST fail-closed DENY skip sendEvent (0 duplicate events)
    const cwd = makeTempRepo();
    const reportMock = vi.fn().mockResolvedValue(undefined);
    const outChunks: string[] = [];
    const origCwd = process.cwd();
    process.chdir(cwd);
    const outSpy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      outChunks.push(String(chunk));
      return true;
    });
    const stdinSpy = vi.spyOn(process.stdin, Symbol.asyncIterator);
    try {
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s-hook-retry",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DELETE FROM users WHERE id = 1" },
        });
      });
      const cHook = makeFakeClock();
      let hookPosts = 0;
      let hookGets = 0;
      await runHook(
        (action, decision, opts) =>
          resolveApproval(action, decision, {
            ...opts,
            now: cHook.now,
            wallNow: cHook.wallNow,
            sleep: cHook.sleep,
            fetchFn: (async (_u: string, init?: RequestInit) => {
              if (init?.method === "POST") {
                hookPosts++;
                return jsonRes(201, {
                  id: APPROVAL_ID,
                  eventId: EVENT_ID,
                  status: "pending",
                  expiresAt: new Date(cHook.wallNow() + 30_000).toISOString(),
                });
              }
              hookGets++;
              if (hookGets <= 4) throw new TypeError("fetch failed");
              return jsonRes(200, {
                id: APPROVAL_ID,
                status: "approved",
                decidedBy: "abhinivesh",
                decidedAt: new Date(cHook.wallNow()).toISOString(),
              });
            }) as unknown as typeof fetch,
          }),
        reportMock,
      );
      expect(hookPosts).toBe(1);
      expect(reportMock).not.toHaveBeenCalled();
      expect(JSON.parse(outChunks.join("")).hookSpecificOutput.permissionDecision).toBe("allow");

      // Post-POST GET 401 inside runHook emits compatible PreToolUse DENY JSON and skips sendEvent
      outChunks.length = 0;
      stdinSpy.mockImplementation(async function* () {
        yield JSON.stringify({
          session_id: "s-hook-fail-closed",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DELETE FROM users WHERE id = 1" },
        });
      });
      const cDeny = makeFakeClock();
      await runHook(
        (action, decision, opts) =>
          resolveApproval(action, decision, {
            ...opts,
            now: cDeny.now,
            wallNow: cDeny.wallNow,
            sleep: cDeny.sleep,
            stderr: () => {},
            fetchFn: (async (_u: string, init?: RequestInit) =>
              init?.method === "POST"
                ? jsonRes(201, {
                    id: APPROVAL_ID,
                    eventId: EVENT_ID,
                    status: "pending",
                    expiresAt: new Date(cDeny.wallNow() + 30_000).toISOString(),
                  })
                : jsonRes(401, { error: "unauthorized" })) as unknown as typeof fetch,
          }),
        reportMock,
      );
      expect(reportMock).not.toHaveBeenCalled();
      const hookDenyOut = JSON.parse(outChunks.join(""));
      expect(hookDenyOut.hookSpecificOutput.hookEventName).toBe("PreToolUse");
      expect(hookDenyOut.hookSpecificOutput.permissionDecision).toBe("deny");
      expect(hookDenyOut.hookSpecificOutput.permissionDecisionReason).toContain(
        "AgentGate [approval.error]:",
      );
    } finally {
      process.chdir(origCwd);
      outSpy.mockRestore();
      stdinSpy.mockRestore();
    }
  });
});
