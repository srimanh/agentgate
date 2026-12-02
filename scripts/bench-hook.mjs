#!/usr/bin/env node
/**
 * Reproducible CLI hook latency benchmark for AgentGate (Issue #27 / CLI-3).
 *
 * Measurement boundary: full built CLI subprocess (`node packages/agentgate/dist/cli/index.js hook`)
 * reading a simulated Claude Code `PreToolUse` JSON payload on stdin inside an isolated temporary
 * repository with event reporting disabled (`AGENTGATE_API_URL` and `AGENTGATE_PROJECT_KEY` unset).
 *
 * Usage:
 *   node scripts/bench-hook.mjs [--iterations=50] [--warmup=2] [--include-sql] [--json]
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const builtCli = join(repoRoot, "packages", "agentgate", "dist", "cli", "index.js");
const templateFile = join(repoRoot, "packages", "agentgate", "templates", "agentgate.yaml");

const SUBPROCESS_TIMEOUT_MS = 5000;
const BUDGET_MS = 100;

function parseIntFlag(prefix, fallback) {
  const arg = process.argv.slice(2).find((a) => a.startsWith(prefix));
  if (!arg) return fallback;
  const val = Number.parseInt(arg.slice(prefix.length), 10);
  if (!Number.isFinite(val) || val < 0) {
    throw new Error(`Invalid value for ${prefix}: ${arg.slice(prefix.length)}`);
  }
  return val;
}

const iterations = parseIntFlag("--iterations=", 50);
const warmupCount = parseIntFlag("--warmup=", 2);
const includeSql = process.argv.includes("--include-sql");
const jsonOutput = process.argv.includes("--json");

if (!existsSync(builtCli)) {
  console.error(`Built CLI not found at ${builtCli}. Run: npm run build -w agentgate`);
  process.exit(1);
}
if (!existsSync(templateFile)) {
  console.error(`Default policy template not found at ${templateFile}.`);
  process.exit(1);
}

/** Build an isolated environment with external telemetry disabled. */
function makeCleanEnv() {
  const env = { ...process.env };
  delete env.AGENTGATE_API_URL;
  delete env.AGENTGATE_PROJECT_KEY;
  return env;
}

/** Nearest-rank percentile on an ascending array of numbers (no interpolation). */
function nearestRank(sorted, p) {
  if (sorted.length === 0) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/** Standard median (mean of middle two for even N) for descriptive reporting. */
function medianOf(sorted) {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round2(n) {
  return Number(n.toFixed(2));
}

function summarizeSamples(samples) {
  if (samples.length === 0) {
    return {
      minMs: null,
      maxMs: null,
      avgMs: null,
      medianMs: null,
      p95Ms: null,
      avgTargetPass: false,
      p95TargetPass: false,
    };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = samples.reduce((acc, v) => acc + v, 0);
  const avgMs = sum / samples.length;
  const medianMs = medianOf(sorted);
  const p95Ms = nearestRank(sorted, 95);
  return {
    minMs: round2(sorted[0]),
    maxMs: round2(sorted[sorted.length - 1]),
    avgMs: round2(avgMs),
    medianMs: round2(medianMs),
    p95Ms: round2(p95Ms),
    avgTargetPass: avgMs < BUDGET_MS,
    p95TargetPass: p95Ms < BUDGET_MS,
  };
}

function runSingleCliInvocation(cwd, env, payload) {
  const t0 = performance.now();
  const res = spawnSync(process.execPath, [builtCli, "hook"], {
    cwd,
    input: payload,
    encoding: "utf8",
    env,
    timeout: SUBPROCESS_TIMEOUT_MS,
  });
  const ms = performance.now() - t0;

  if (res.error) {
    return { ok: false, ms, reason: `spawn error: ${res.error.message}` };
  }
  if (res.status !== 0) {
    return {
      ok: false,
      ms,
      reason: `non-zero exit ${res.status}: ${res.stderr.trim() || "(no stderr)"}`,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(res.stdout);
  } catch {
    return { ok: false, ms, reason: `invalid stdout JSON: ${res.stdout.slice(0, 120)}` };
  }
  const hookOut = parsed?.hookSpecificOutput;
  if (hookOut?.hookEventName !== "PreToolUse" || hookOut?.permissionDecision !== "allow") {
    return {
      ok: false,
      ms,
      reason: `unexpected decision (${hookOut?.permissionDecision}): ${hookOut?.permissionDecisionReason}`,
    };
  }
  return { ok: true, ms };
}

function benchmarkCase(name, cwd, env, payload) {
  const warmupSamples = [];
  const warmupFailures = [];
  for (let i = 0; i < warmupCount; i++) {
    const r = runSingleCliInvocation(cwd, env, payload);
    if (r.ok) warmupSamples.push(round2(r.ms));
    else warmupFailures.push({ run: i + 1, ms: round2(r.ms), reason: r.reason });
  }

  const samples = [];
  const failures = [];
  for (let i = 0; i < iterations; i++) {
    const r = runSingleCliInvocation(cwd, env, payload);
    if (r.ok) samples.push(round2(r.ms));
    else failures.push({ run: i + 1, ms: round2(r.ms), reason: r.reason });
  }

  const stats = summarizeSamples(samples);
  const allSucceeded = failures.length === 0 && warmupFailures.length === 0;
  return {
    name,
    command: `node packages/agentgate/dist/cli/index.js hook`,
    measurementBoundary: "Full built CLI subprocess invocation (reporting disabled)",
    warmupCount,
    warmupSamplesMs: warmupSamples,
    warmupFailures,
    requestedIterations: iterations,
    validSamples: samples.length,
    failureCount: failures.length,
    failures,
    ...stats,
    avgTargetPass: allSucceeded && stats.avgTargetPass,
    p95TargetPass: allSucceeded && stats.p95TargetPass,
    rawSamplesMs: samples,
  };
}

function measureEmptyNodeStartup(env, count = 10) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const t0 = performance.now();
    const res = spawnSync(process.execPath, ["-e", ""], {
      encoding: "utf8",
      env,
      timeout: SUBPROCESS_TIMEOUT_MS,
    });
    const ms = performance.now() - t0;
    if (res.status === 0 && !res.error) samples.push(round2(ms));
  }
  return {
    runs: samples.length,
    ...summarizeSamples(samples),
    rawSamplesMs: samples,
  };
}

const tempDir = mkdtempSync(join(tmpdirPath(), "agentgate-bench-"));
function tmpdirPath() {
  return os.tmpdir();
}

let exitCode = 0;
try {
  copyFileSync(templateFile, join(tempDir, "agentgate.yaml"));
  const cleanEnv = makeCleanEnv();

  const cpus = os.cpus();
  const metadata = {
    nodeVersion: process.version,
    platform: process.platform,
    release: os.release(),
    arch: os.arch(),
    cpuModel: cpus[0]?.model ?? "unknown",
    cpuCores: cpus.length,
    budgetMs: BUDGET_MS,
    subprocessTimeoutMs: SUBPROCESS_TIMEOUT_MS,
  };

  const emptyNode = measureEmptyNodeStartup(cleanEnv, 10);

  const safeBashPayload = JSON.stringify({
    session_id: "bench-session",
    tool_name: "Bash",
    tool_input: { command: "ls" },
  });
  const bashResult = benchmarkCase("safe-bash-allow (ls)", tempDir, cleanEnv, safeBashPayload);
  if (bashResult.failureCount > 0 || bashResult.warmupFailures.length > 0) exitCode = 1;

  const cases = [bashResult];
  if (includeSql) {
    const safeSqlPayload = JSON.stringify({
      session_id: "bench-session",
      tool_name: "mcp__prod-db__query",
      tool_input: { sql: "SELECT count(*) FROM users" },
    });
    const sqlResult = benchmarkCase(
      "safe-sql-allow (SELECT count(*) FROM users)",
      tempDir,
      cleanEnv,
      safeSqlPayload,
    );
    if (sqlResult.failureCount > 0 || sqlResult.warmupFailures.length > 0) exitCode = 1;
    cases.push(sqlResult);
  }

  const report = { metadata, emptyNodeStartup: emptyNode, cases };
  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("AgentGate Hook Subprocess Latency Benchmark");
    console.log(
      `Env: Node ${metadata.nodeVersion} | ${metadata.platform} ${metadata.release} (${metadata.arch}) | ${metadata.cpuModel} (${metadata.cpuCores} cores)`,
    );
    console.log(`Budget: < ${BUDGET_MS} ms (average & nearest-rank p95)`);
    console.log(
      `Empty Node startup (node -e "", ${emptyNode.runs} runs): avg ${emptyNode.avgMs} ms, median ${emptyNode.medianMs} ms, p95 ${emptyNode.p95Ms} ms, min ${emptyNode.minMs} ms, max ${emptyNode.maxMs} ms`,
    );
    for (const c of cases) {
      console.log(`\n=== ${c.name} ===`);
      console.log(`Boundary: ${c.measurementBoundary}`);
      console.log(`Command:  ${c.command}`);
      console.log(
        `Warm-up (${c.warmupCount}, excluded): ${c.warmupSamplesMs.join(", ") || "none"} ms`,
      );
      console.log(
        `Samples:  ${c.validSamples}/${c.requestedIterations} valid, ${c.failureCount} failed`,
      );
      console.log(
        `Latency:  min=${c.minMs} ms | median=${c.medianMs} ms | avg=${c.avgMs} ms | p95=${c.p95Ms} ms | max=${c.maxMs} ms`,
      );
      console.log(
        `Targets:  average < ${BUDGET_MS} ms: ${c.avgTargetPass ? "PASS" : "FAIL"} | p95 < ${BUDGET_MS} ms: ${c.p95TargetPass ? "PASS" : "FAIL"}`,
      );
      console.log(`Raw (ms): ${c.rawSamplesMs.join(", ")}`);
      if (c.failures.length > 0) {
        console.error(`Failures: ${JSON.stringify(c.failures)}`);
      }
    }
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

process.exit(exitCode);
