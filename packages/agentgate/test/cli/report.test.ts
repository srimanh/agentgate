import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { REPORT_TIMEOUT_MS, sendEvent } from "../../src/cli/report.js";
import { ALLOW, type Action, type Decision } from "../../src/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..", "..");
const repoRoot = resolve(pkgRoot, "..", "..");
const require = createRequire(import.meta.url);

let buildRoot = "";
let builtCli = "";
let builtHookJs = "";

const servers: http.Server[] = [];
const tempDirs: string[] = [];

function makeTempDir(prefix = "agentgate-report-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makePolicyRepo(): string {
  const dir = makeTempDir("agentgate-report-repo-");
  const template = join(pkgRoot, "templates", "agentgate.yaml");
  if (existsSync(template)) {
    copyFileSync(template, join(dir, "agentgate.yaml"));
  }
  return dir;
}

async function startServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ server: http.Server; url: string }> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolveListen) => {
    server.listen(0, "127.0.0.1", () => resolveListen());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Expected numeric port");
  return { server, url: `http://127.0.0.1:${addr.port}` };
}

async function getUnboundUrl(): Promise<string> {
  const { server, url } = await startServer((_req, res) => {
    res.statusCode = 200;
    res.end();
  });
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  return url;
}

function runCliAsync(
  cwd: string,
  payload: string,
  envOverrides: Record<string, string | undefined>,
): Promise<{
  code: number | null;
  stdout: string;
  stderr: string;
  stdoutMs: number;
  closeMs: number;
}> {
  return new Promise((resolveRun, rejectRun) => {
    const env = { ...process.env };
    delete env.AGENTGATE_API_URL;
    delete env.AGENTGATE_PROJECT_KEY;
    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }

    const t0 = performance.now();
    const child = spawn(process.execPath, [builtCli, "hook"], {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let stdoutMs = -1;

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (stdoutMs < 0) stdoutMs = performance.now() - t0;
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", rejectRun);
    child.on("close", (code) => {
      const closeMs = performance.now() - t0;
      resolveRun({
        code,
        stdout,
        stderr,
        stdoutMs: stdoutMs < 0 ? closeMs : stdoutMs,
        closeMs,
      });
    });

    child.stdin.end(payload);
  });
}

function runNodeScriptAsync(
  code: string,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
      cwd: pkgRoot,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => (stdout += d));
    child.stderr.on("data", (d: string) => (stderr += d));
    child.on("error", rejectRun);
    child.on("close", (codeStatus) => resolveRun({ code: codeStatus, stdout, stderr }));
  });
}

describe("reporting and hook resilience (CLI-3)", () => {
  const origApiUrl = process.env.AGENTGATE_API_URL;
  const origProjectKey = process.env.AGENTGATE_PROJECT_KEY;

  beforeAll(() => {
    // Compile into an isolated temp directory so tests work with no pre-existing dist/
    // and never race with parallel test workers or builds.
    buildRoot = mkdtempSync(join(tmpdir(), "agentgate-report-build-"));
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
    builtHookJs = join(distDir, "cli", "hook.js");
  });

  afterEach(async () => {
    if (origApiUrl === undefined) delete process.env.AGENTGATE_API_URL;
    else process.env.AGENTGATE_API_URL = origApiUrl;
    if (origProjectKey === undefined) delete process.env.AGENTGATE_PROJECT_KEY;
    else process.env.AGENTGATE_PROJECT_KEY = origProjectKey;

    while (servers.length > 0) {
      const s = servers.pop()!;
      s.closeAllConnections?.();
      await new Promise<void>((resolveClose) => s.close(() => resolveClose()));
    }
  });

  afterAll(() => {
    for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
    if (buildRoot) rmSync(buildRoot, { recursive: true, force: true });
  });

  const sampleAction: Action = {
    tool: "shell",
    input: "ls -la",
    sessionId: "sess-1",
    user: "tester",
  };
  const sampleDecision: Decision = ALLOW;

  it("defines a short bounded provisional timeout constant", () => {
    expect(REPORT_TIMEOUT_MS).toBe(400);
  });

  it("1. skips reporting cleanly when AGENTGATE_API_URL is unset", async () => {
    delete process.env.AGENTGATE_API_URL;
    delete process.env.AGENTGATE_PROJECT_KEY;
    await expect(sendEvent(sampleAction, sampleDecision)).resolves.toBeUndefined();
  });

  it("posts authenticated events without raw input or decision reasons", async () => {
    let seenUrl = "";
    let seenMethod = "";
    let seenKey = "";
    let seenBody: Record<string, unknown> | null = null;

    const { url } = await startServer((req, res) => {
      seenUrl = req.url ?? "";
      seenMethod = req.method ?? "";
      seenKey = String(req.headers["x-agentgate-key"] ?? "");
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        seenBody = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
        res.statusCode = 201;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "evt-1" }));
      });
    });

    process.env.AGENTGATE_API_URL = url;
    process.env.AGENTGATE_PROJECT_KEY = "synthetic-test-key";

    const longInput = "a".repeat(4500);
    await sendEvent({ ...sampleAction, input: longInput }, sampleDecision);

    expect(seenMethod).toBe("POST");
    expect(seenUrl).toBe("/api/events");
    expect(seenKey).toBe("synthetic-test-key");
    expect(seenBody).not.toBeNull();
    expect(seenBody?.decision).toBe("allow");
    expect(typeof seenBody?.input).toBe("string");
    expect(seenBody?.input).toBe("[REDACTED: input omitted from telemetry]");
    expect(seenBody?.reason).toBe("AgentGate decision: allow. See the rule for context.");
  });

  it.each([
    "https://fixture:placeholder@example.test/",
    "https://example.test/?key=%73k-synthetic012345678901&other=%ZZ",
    "postgresql://fixture:placeholder@example.test/db",
    "https://example.test/?key=sample&token=fixturevalue0123456789012345",
    "https://example.test/?note=a%26b&pass%77ord=a%21b",
    "https://example.test/#pwd=x",
  ])("omits credential-bearing URL and untrusted metadata from the event", async (fixtureUrl) => {
    let body = "";
    const { url } = await startServer((req, res) => {
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => {
        body += chunk;
      });
      req.on("end", () => {
        res.writeHead(201).end();
      });
    });
    process.env.AGENTGATE_API_URL = url;
    process.env.AGENTGATE_PROJECT_KEY = "synthetic-test-key";
    await sendEvent(
      { ...sampleAction, target: "private-target-fixture", input: `curl '${fixtureUrl}'` },
      {
        decision: "block",
        rule: "secrets.url-credential",
        reason: `Credential in ${fixtureUrl}`,
        risk: "high",
      },
    );
    expect(JSON.parse(body).input).toContain("[REDACTED");
    expect(body).not.toContain(fixtureUrl);
    expect(body).not.toContain("private-target-fixture");
  });

  it("omits database passwords and unclassified shell input from telemetry", async () => {
    const received: string[] = [];
    const { url } = await startServer((req, res) => {
      let body = "";
      req.on("data", (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on("end", () => {
        received.push(body);
        res.writeHead(201).end();
      });
    });
    process.env.AGENTGATE_API_URL = url;
    process.env.AGENTGATE_PROJECT_KEY = "synthetic-test-key";
    for (const input of ["PGPASSWORD=fixture-private psql", "printf 'unclosed-fixture"]) {
      await sendEvent({ ...sampleAction, input }, sampleDecision);
    }
    expect(received).toHaveLength(2);
    for (const body of received) {
      expect(JSON.parse(body).input).toContain("[REDACTED");
      expect(body).not.toMatch(/fixture-private|unclosed-fixture/);
    }
  });

  it("rejects a telemetry redirect without contacting its destination", async () => {
    let requests = 0;
    const destination = await startServer((_req, res) => {
      requests++;
      res.end();
    });
    const api = await startServer((_req, res) => {
      res.writeHead(307, { location: destination.url }).end();
    });
    process.env.AGENTGATE_API_URL = api.url;
    process.env.AGENTGATE_PROJECT_KEY = "synthetic-test-key";
    await expect(sendEvent(sampleAction, sampleDecision)).rejects.toThrow();
    expect(requests).toBe(0);
  });

  it("7-9. aborts a hanging server cleanly at the bounded reporting timeout", async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reachedServer = false;

    const { url } = await startServer((req, res) => {
      reachedServer = true;
      // Intentionally delay longer than REPORT_TIMEOUT_MS without responding first.
      timer = setTimeout(() => {
        if (!res.destroyed) {
          res.statusCode = 200;
          res.end();
        }
      }, REPORT_TIMEOUT_MS * 4);
      res.on("close", () => {
        if (timer) clearTimeout(timer);
      });
    });

    process.env.AGENTGATE_API_URL = url;
    process.env.AGENTGATE_PROJECT_KEY = "synthetic-test-key";

    const t0 = performance.now();
    await expect(sendEvent(sampleAction, sampleDecision)).rejects.toThrow();
    const elapsed = performance.now() - t0;

    if (timer) clearTimeout(timer);
    expect(reachedServer).toBe(true);
    // Aborted before the mock server's 4x timeout window.
    expect(elapsed).toBeLessThan(REPORT_TIMEOUT_MS * 3);
  });

  it("emits valid hook stdout before a slow/hanging dashboard times out", async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sawPost = false;
    let serverFinishedBeforeClientAborted = false;

    const { url } = await startServer((req, res) => {
      sawPost = true;
      req.resume();
      timer = setTimeout(() => {
        serverFinishedBeforeClientAborted = true;
        res.statusCode = 200;
        res.end();
      }, REPORT_TIMEOUT_MS * 4);
      res.on("close", () => {
        if (timer) clearTimeout(timer);
      });
    });

    const cwd = makePolicyRepo();
    const payload = JSON.stringify({
      session_id: "s-hang",
      tool_name: "Bash",
      tool_input: { command: "ls" },
    });

    const res = await runCliAsync(cwd, payload, {
      AGENTGATE_API_URL: url,
      AGENTGATE_PROJECT_KEY: "synthetic-key",
    });

    if (timer) clearTimeout(timer);
    expect(res.code).toBe(0);
    expect(res.stderr).toBe("");
    const parsed = JSON.parse(res.stdout) as {
      hookSpecificOutput: { hookEventName: string; permissionDecision: string };
    };
    expect(parsed.hookSpecificOutput.hookEventName).toBe("PreToolUse");
    expect(parsed.hookSpecificOutput.permissionDecision).toBe("allow");
    expect(sawPost).toBe(true);
    expect(serverFinishedBeforeClientAborted).toBe(false);
    expect(res.stdoutMs).toBeLessThanOrEqual(res.closeMs);
  });

  it("allows in-budget telemetry responses to complete cleanly after stdout is emitted", async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delivered = false;
    let sawStdoutBeforeResponseEnd = false;
    let stdoutReceived = false;

    const { url } = await startServer((req, res) => {
      req.resume();
      timer = setTimeout(() => {
        sawStdoutBeforeResponseEnd = stdoutReceived;
        delivered = true;
        res.statusCode = 201;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "evt-slow-ok" }));
      }, 150);
      res.on("close", () => {
        if (timer) clearTimeout(timer);
      });
    });

    const cwd = makePolicyRepo();
    const payload = JSON.stringify({
      session_id: "s-slow-ok",
      tool_name: "Bash",
      tool_input: { command: "ls" },
    });

    const runPromise = new Promise<{ code: number | null; stdout: string; stderr: string }>(
      (resolveRun, rejectRun) => {
        const env = { ...process.env, AGENTGATE_API_URL: url, AGENTGATE_PROJECT_KEY: "syn-key" };
        const child = spawn(process.execPath, [builtCli, "hook"], {
          cwd,
          env,
          stdio: ["pipe", "pipe", "pipe"],
        });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (c: string) => {
          stdoutReceived = true;
          stdout += c;
        });
        child.stderr.on("data", (c: string) => {
          stderr += c;
        });
        child.on("error", rejectRun);
        child.on("close", (code) => resolveRun({ code, stdout, stderr }));
        child.stdin.end(payload);
      },
    );

    const res = await runPromise;
    if (timer) clearTimeout(timer);
    expect(res.code).toBe(0);
    expect(res.stderr).toBe("");
    expect(JSON.parse(res.stdout).hookSpecificOutput.permissionDecision).toBe("allow");
    expect(delivered).toBe(true);
    expect(sawStdoutBeforeResponseEnd).toBe(true);
  });

  it("preserves stdout allow/ask/deny decisions on HTTP 500, connection refused, and slow responses", async () => {
    const cwd = makePolicyRepo();
    const refusedUrl = await getUnboundUrl();

    const { url: error500Url } = await startServer((req, res) => {
      req.resume();
      req.on("end", () => {
        res.statusCode = 500;
        res.end("internal error");
      });
    });

    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    const { url: slowUrl } = await startServer((req, res) => {
      req.resume();
      slowTimer = setTimeout(() => {
        if (!res.destroyed) {
          res.statusCode = 200;
          res.end();
        }
      }, REPORT_TIMEOUT_MS * 3);
      res.on("close", () => {
        if (slowTimer) clearTimeout(slowTimer);
      });
    });

    const payloads = [
      {
        label: "allow",
        payload: JSON.stringify({
          session_id: "s1",
          tool_name: "Bash",
          tool_input: { command: "ls" },
        }),
        expectedDecision: "allow",
      },
      {
        label: "ask (prod write)",
        payload: JSON.stringify({
          session_id: "s1",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DELETE FROM users WHERE id = 1" },
        }),
        expectedDecision: "ask",
      },
      {
        label: "deny (rm -rf)",
        payload: JSON.stringify({
          session_id: "s1",
          tool_name: "Bash",
          tool_input: { command: "rm -rf ./tmp" },
        }),
        expectedDecision: "deny",
      },
      {
        label: "deny (DROP TABLE)",
        payload: JSON.stringify({
          session_id: "s1",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DROP TABLE users" },
        }),
        expectedDecision: "deny",
      },
    ];

    for (const endpoint of [
      { name: "connection-refused", url: refusedUrl },
      { name: "http-500", url: error500Url },
      { name: "slow-timeout", url: slowUrl },
    ]) {
      const results = await Promise.all(
        payloads.map(async (tc) => ({
          tc,
          res: await runCliAsync(cwd, tc.payload, {
            AGENTGATE_API_URL: endpoint.url,
            AGENTGATE_PROJECT_KEY: "synthetic-key",
          }),
        })),
      );
      for (const { tc, res } of results) {
        expect(res.code, `${endpoint.name} / ${tc.label}`).toBe(0);
        // allow uses silent telemetry; ask logs sanitized errors; deny prints plain denial text on non-TTY stderr.
        if (tc.expectedDecision === "ask") {
          expect(res.stderr, `${endpoint.name} / ${tc.label}`).not.toContain("synthetic-key");
        } else if (tc.expectedDecision === "deny") {
          expect(res.stderr, `${endpoint.name} / ${tc.label}`).toContain("BLOCK");
          expect(res.stderr, `${endpoint.name} / ${tc.label}`).toContain("rule:");
          expect(res.stderr, `${endpoint.name} / ${tc.label}`).not.toContain("synthetic-key");
          expect(res.stderr, `${endpoint.name} / ${tc.label}`).not.toContain("\x1b[");
        } else {
          expect(res.stderr, `${endpoint.name} / ${tc.label}`).toBe("");
        }
        const parsed = JSON.parse(res.stdout) as {
          hookSpecificOutput: { hookEventName: string; permissionDecision: string };
        };
        expect(parsed.hookSpecificOutput.hookEventName).toBe("PreToolUse");
        expect(parsed.hookSpecificOutput.permissionDecision, `${endpoint.name} / ${tc.label}`).toBe(
          tc.expectedDecision,
        );
      }
    }
    if (slowTimer) clearTimeout(slowTimer);
  }, 15000);

  it("lazy-loads node-sql-parser only on SQL evaluation and fails safe if parser load fails", async () => {
    const cwd = makePolicyRepo();

    const lazyCheckScript = `
      import { createRequire } from "node:module";
      import { evaluateHook } from ${JSON.stringify(builtHookJs)};
      const req = createRequire(import.meta.url);
      const cwd = ${JSON.stringify(cwd)};
      process.chdir(cwd);

      const hasParserLoaded = () =>
        Object.keys(req.cache).some((k) => k.includes("node-sql-parser"));

      const bashRes = evaluateHook(
        JSON.stringify({ session_id: "s1", tool_name: "Bash", tool_input: { command: "ls" } }),
      );
      const afterBash = hasParserLoaded();

      const sqlRes = evaluateHook(
        JSON.stringify({ session_id: "s1", tool_name: "mcp__prod-db__query", tool_input: { sql: "SELECT 1" } }),
      );
      const afterSql = hasParserLoaded();

      console.log(JSON.stringify({
        bashDecision: bashRes.decision?.decision,
        afterBash,
        sqlDecision: sqlRes.decision?.decision,
        afterSql,
      }));
    `;

    const lazyOut = await runNodeScriptAsync(lazyCheckScript);
    expect(lazyOut.code).toBe(0);
    expect(JSON.parse(lazyOut.stdout)).toEqual({
      bashDecision: "allow",
      afterBash: false,
      sqlDecision: "allow",
      afterSql: true,
    });

    const failSafeParserScript = `
      import { createRequire } from "node:module";
      const req = createRequire(import.meta.url);
      const Module = req("node:module");
      const origLoad = Module._load;
      Module._load = function (id, ...rest) {
        if (id === "node-sql-parser") throw new Error("simulated missing parser");
        return origLoad.call(this, id, ...rest);
      };
      const { evaluateHook } = await import(${JSON.stringify(builtHookJs)});
      process.chdir(${JSON.stringify(cwd)});
      const res = evaluateHook(
        JSON.stringify({ session_id: "s1", tool_name: "mcp__staging__query", tool_input: { sql: "DELETE FROM users" } }),
      );
      console.log(JSON.stringify(res.decision));
    `;

    const failOut = await runNodeScriptAsync(failSafeParserScript);
    expect(failOut.code).toBe(0);
    const decision = JSON.parse(failOut.stdout) as Decision;
    expect(decision.decision).toBe("ask");
    expect(decision.rule).toBe("agentgate.error");
  });
});
