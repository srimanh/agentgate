import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatExplanation, parseExplainArgs } from "../../src/cli/explain.js";
import { explainAction } from "../../src/engine/explain.js";
import { action, policy } from "../helpers.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..", "..");
const repoRoot = resolve(pkgRoot, "..", "..");
const require = createRequire(import.meta.url);
let buildRoot = "";
let cli = "";
let cwd = "";

beforeAll(() => {
  buildRoot = mkdtempSync(join(tmpdir(), "agentgate-explain-build-"));
  const distDir = join(buildRoot, "dist");
  mkdirSync(distDir, { recursive: true });
  symlinkSync(join(repoRoot, "node_modules"), join(buildRoot, "node_modules"), "dir");
  symlinkSync(join(pkgRoot, "templates"), join(buildRoot, "templates"), "dir");
  execFileSync(
    process.execPath,
    [
      require.resolve("typescript/bin/tsc"),
      "-p",
      join(pkgRoot, "tsconfig.json"),
      "--outDir",
      distDir,
    ],
    { cwd: pkgRoot, stdio: "pipe" },
  );
  cli = join(distDir, "cli", "index.js");
  cwd = mkdtempSync(join(tmpdir(), "agentgate-explain-cwd-"));
}, 120_000);

afterAll(() => {
  rmSync(buildRoot, { recursive: true, force: true });
  rmSync(cwd, { recursive: true, force: true });
});

function run(args: string[], dir = cwd) {
  const env = { ...process.env };
  delete env.NO_COLOR;
  delete env.FORCE_COLOR;
  return spawnSync(process.execPath, [cli, "explain", ...args], {
    cwd: dir,
    env,
    encoding: "utf8",
  });
}

describe("parseExplainArgs", () => {
  it("parses tool, target, json and input", () => {
    expect(parseExplainArgs(["--sql", "--target", "prod-db", "--json", "DROP TABLE x"])).toEqual({
      tool: "sql",
      target: "prod-db",
      json: true,
      input: "DROP TABLE x",
    });
    expect(parseExplainArgs(["--http", "curl x"]).tool).toBe("http");
    expect(parseExplainArgs(["ls"]).tool).toBe("shell");
  });
});

describe("formatExplanation", () => {
  const e = explainAction(action("shell", "find . -delete"), policy, new Map());
  it("draws a coloured panel when colour is on", () => {
    const out = formatExplanation(e, { color: true, panel: true });
    expect(out).toContain("\x1b[31m");
    expect(out).toContain("╭");
    expect(out).toContain("rule: pack.core.find-delete");
    expect(out).toContain("pack: core");
    expect(out).toMatch(/safer: Run the same find/);
    expect(out).toContain("risk: high");
  });
  it("prints plain lines with no ANSI when colour is off", () => {
    const out = formatExplanation(e, { color: false, panel: false });
    expect(out).not.toContain("\x1b[");
    expect(out).not.toContain("╭");
    expect(out.split("\n")[0]).toBe("BLOCK");
  });
  it("panel without colour has no ANSI", () => {
    expect(formatExplanation(e, { color: false, panel: true })).not.toContain("\x1b[");
  });
  it("omits pack and safer for a plain allow", () => {
    const out = formatExplanation(explainAction(action("shell", "ls"), policy), {
      color: true,
      panel: true,
    });
    expect(out).toContain("\x1b[32m");
    expect(out).not.toContain("pack:");
    expect(out).not.toContain("safer:");
  });
  it("colours ask yellow", () => {
    const ask = explainAction(action("sql", "DELETE FROM t WHERE id=1", "prod-db"), policy);
    expect(ask.decision.decision).toBe("ask");
    expect(formatExplanation(ask, { color: true, panel: true })).toContain("\x1b[33m");
  });
});

describe("agentgate explain (subprocess)", () => {
  it("block -> plain output (non-TTY), exit 1", () => {
    const r = run(["find . -name '*.log' -delete"]);
    expect(r.status).toBe(1);
    expect(r.stdout).not.toContain("\x1b[");
    expect(r.stdout).toContain("BLOCK");
    expect(r.stdout).toContain("rule: pack.core.find-delete");
    expect(r.stdout).toContain("safer:");
  });
  it("allow -> exit 0", () => {
    const r = run(["ls -la"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("ALLOW");
  });
  it("ask -> exit 2", () => {
    const r = run(["--sql", "--target", "prod-db", "DELETE FROM t WHERE id = 1"]);
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("ASK");
  });
  it("--json prints the Explanation", () => {
    const r = run(["--json", "--sql", "DROP TABLE users"]);
    expect(r.status).toBe(1);
    const j = JSON.parse(r.stdout);
    expect(j.rule).toBe("sql.no-drop");
    expect(j.decision.decision).toBe("block");
    expect(j.saferAlternative).toMatch(/archive/);
  });
  it("NO_COLOR keeps output free of ANSI", () => {
    const r = spawnSync(process.execPath, [cli, "explain", "rm -rf /"], {
      cwd,
      env: { ...process.env, NO_COLOR: "1" },
      encoding: "utf8",
    });
    expect(r.stdout).not.toContain("\x1b[");
  });
  it("missing input -> usage, exit 1", () => {
    const r = run([]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Usage: agentgate explain");
  });
  it("invalid policy -> clean PolicyError, exit 1", () => {
    const bad = mkdtempSync(join(tmpdir(), "agentgate-explain-bad-"));
    writeFileSync(join(bad, "agentgate.yaml"), "version: [\n");
    const r = run(["ls"], bad);
    rmSync(bad, { recursive: true, force: true });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^agentgate: /);
    expect(r.stderr).not.toContain("    at ");
  });
});
