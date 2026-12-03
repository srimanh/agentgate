import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, it, expect } from "vitest";
import {
  InitError,
  DIRECT_HOOK_COMMAND,
  resolveLocalInstallation,
  runInit,
} from "../../src/cli/init.js";
import { loadPolicy, templatePath } from "../../src/policy.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..", "..");
const builtCli = join(pkgRoot, "dist", "cli", "index.js");
const require = createRequire(import.meta.url);

const tempDirs: string[] = [];
function makeTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "agentgate-init-"));
  tempDirs.push(dir);
  return dir;
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.AGENTGATE_API_URL;
  delete env.AGENTGATE_PROJECT_KEY;
  return env;
}

function runBuiltCli(cwd: string, args: string[], stdin?: string) {
  return spawnSync(process.execPath, [builtCli, ...args], {
    cwd,
    input: stdin,
    encoding: "utf8",
    env: cleanEnv(),
  });
}

describe("agentgate init (CLI-1)", () => {
  beforeAll(() => {
    const tscBin = require.resolve("typescript/bin/tsc");
    execFileSync(process.execPath, [tscBin, "-p", join(pkgRoot, "tsconfig.json")], {
      cwd: pkgRoot,
      stdio: "pipe",
    });
  });

  afterAll(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  });

  it("initializes a fresh repo with the default template and valid PreToolUse hook timeout", () => {
    const dir = makeTempRepo();
    runInit(dir);

    const yamlPath = join(dir, "agentgate.yaml");
    const settingsPath = join(dir, ".claude", "settings.json");
    expect(existsSync(yamlPath)).toBe(true);
    expect(existsSync(settingsPath)).toBe(true);
    expect(readFileSync(yamlPath, "utf8")).toBe(readFileSync(templatePath(), "utf8"));
    expect(() => loadPolicy(dir)).not.toThrow();

    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    expect(settings).toEqual({
      hooks: {
        PreToolUse: [
          {
            matcher: "*",
            hooks: [{ type: "command", command: DIRECT_HOOK_COMMAND, timeout: 130 }],
          },
        ],
      },
    });
  });

  it("is idempotent on repeated initialization and adds no duplicate hooks", () => {
    const dir = makeTempRepo();
    runInit(dir);
    const firstSettings = readFileSync(join(dir, ".claude", "settings.json"), "utf8");
    runInit(dir);
    expect(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).toBe(firstSettings);
    const settings = JSON.parse(firstSettings);
    expect(settings.hooks.PreToolUse).toHaveLength(1);
    expect(settings.hooks.PreToolUse[0].hooks[0].timeout).toBe(130);
  });

  it("preserves custom agentgate.yaml, unrelated settings, and existing PreToolUse hooks", () => {
    const dir = makeTempRepo();
    const customYaml = "version: 1\nproject: custom-repo\n";
    writeFileSync(join(dir, "agentgate.yaml"), customYaml);
    mkdirSync(join(dir, ".claude"), { recursive: true });
    writeFileSync(
      join(dir, ".claude", "settings.json"),
      JSON.stringify(
        {
          theme: "dark",
          model: "claude-sonnet",
          permissions: { allow: ["Bash(git status)"] },
          hooks: {
            PostToolUse: [{ matcher: "Write", hooks: [{ type: "command", command: "prettier" }] }],
            PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo audit" }] }],
          },
        },
        null,
        2,
      ),
    );

    runInit(dir);

    expect(readFileSync(join(dir, "agentgate.yaml"), "utf8")).toBe(customYaml);
    const settings = JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"));
    expect(settings.theme).toBe("dark");
    expect(settings.model).toBe("claude-sonnet");
    expect(settings.permissions).toEqual({ allow: ["Bash(git status)"] });
    expect(settings.hooks.PostToolUse).toHaveLength(1);
    expect(settings.hooks.PreToolUse).toHaveLength(2);
    expect(settings.hooks.PreToolUse[0].hooks[0]).toEqual({
      type: "command",
      command: "echo audit",
    });
    expect(settings.hooks.PreToolUse[1].hooks[0]).toEqual({
      type: "command",
      command: DIRECT_HOOK_COMMAND,
      timeout: 130,
    });
  });

  it.each([
    [30, 40],
    [300, 310],
    [900, 910],
    [120.4, 131],
  ])(
    "derives hook timeout (%s -> %s) from custom approval.timeout_seconds",
    (rawTimeout, expectedTimeout) => {
      const dir = makeTempRepo();
      const customYaml = `version: 1\nproject: custom\napproval:\n  timeout_seconds: ${rawTimeout}\n`;
      writeFileSync(join(dir, "agentgate.yaml"), customYaml);

      runInit(dir);

      expect(readFileSync(join(dir, "agentgate.yaml"), "utf8")).toBe(customYaml);
      const settings = JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"));
      expect(settings.hooks.PreToolUse[0].hooks[0].timeout).toBe(expectedTimeout);
    },
  );

  it("falls back to default timeout when approval or timeout_seconds is omitted", () => {
    const dirNoApproval = makeTempRepo();
    writeFileSync(join(dirNoApproval, "agentgate.yaml"), "version: 1\nproject: minimal\n");
    runInit(dirNoApproval);
    const s1 = JSON.parse(readFileSync(join(dirNoApproval, ".claude", "settings.json"), "utf8"));
    expect(s1.hooks.PreToolUse[0].hooks[0].timeout).toBe(130);

    const dirEmptyApproval = makeTempRepo();
    writeFileSync(
      join(dirEmptyApproval, "agentgate.yaml"),
      "version: 1\nproject: minimal\napproval: {}\n",
    );
    runInit(dirEmptyApproval);
    const s2 = JSON.parse(readFileSync(join(dirEmptyApproval, ".claude", "settings.json"), "utf8"));
    expect(s2.hooks.PreToolUse[0].hooks[0].timeout).toBe(130);
  });

  it.each([
    ["missing timeout", undefined, 130, true],
    ["insufficient timeout 60", 60, 130, true],
    ["invalid string timeout", "60", 130, true],
    ["invalid non-positive timeout", 0, 130, true],
    ["invalid float timeout", 120.5, 130, true],
    ["equal timeout 130", 130, 130, false],
    ["larger timeout 1200", 1200, 1200, false],
  ])(
    "migrates existing AgentGate hook idempotently (%s)",
    (_label, initialTimeout, expectedTimeout, expectWrite) => {
      const dir = makeTempRepo();
      mkdirSync(join(dir, ".claude"), { recursive: true });
      const settingsPath = join(dir, ".claude", "settings.json");
      const hookEntry: Record<string, unknown> = {
        type: "command",
        command: DIRECT_HOOK_COMMAND,
        statusMessage: "Checking AgentGate policy",
      };
      if (initialTimeout !== undefined) hookEntry.timeout = initialTimeout;

      const raw = JSON.stringify(
        {
          hooks: {
            PreToolUse: [{ matcher: "Bash|Write", hooks: [hookEntry] }],
          },
        },
        null,
        2,
      );
      writeFileSync(settingsPath, raw);

      runInit(dir);

      const afterRaw = readFileSync(settingsPath, "utf8");
      if (!expectWrite) {
        expect(afterRaw).toBe(raw);
      }
      const parsed = JSON.parse(afterRaw);
      expect(parsed.hooks.PreToolUse).toHaveLength(1);
      expect(parsed.hooks.PreToolUse[0].matcher).toBe("Bash|Write");
      expect(parsed.hooks.PreToolUse[0].hooks[0]).toEqual({
        type: "command",
        command: DIRECT_HOOK_COMMAND,
        statusMessage: "Checking AgentGate policy",
        timeout: expectedTimeout,
      });

      // Second init is byte-for-byte idempotent.
      const secondBefore = readFileSync(settingsPath, "utf8");
      runInit(dir);
      expect(readFileSync(settingsPath, "utf8")).toBe(secondBefore);
    },
  );

  it("migrates standalone legacy npx agentgate hook while preserving valid timeouts, matchers, and idempotency", () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          hooks: {
            PreToolUse: [
              {
                matcher: "Bash|Write",
                hooks: [
                  {
                    type: "command",
                    command: "npx agentgate hook",
                    statusMessage: "Checking AgentGate policy",
                    timeout: 1200,
                  },
                ],
              },
            ],
          },
        },
        null,
        2,
      ),
    );

    runInit(dir);
    const afterFirst = readFileSync(settingsPath, "utf8");
    const parsed = JSON.parse(afterFirst);
    expect(parsed.hooks.PreToolUse[0].matcher).toBe("Bash|Write");
    expect(parsed.hooks.PreToolUse[0].hooks[0]).toEqual({
      type: "command",
      command: DIRECT_HOOK_COMMAND,
      statusMessage: "Checking AgentGate policy",
      timeout: 1200,
    });

    runInit(dir);
    expect(readFileSync(settingsPath, "utf8")).toBe(afterFirst);
  });

  it("upgrades existing hook on policy increase and preserves larger timeout on decrease", () => {
    const dir = makeTempRepo();
    writeFileSync(
      join(dir, "agentgate.yaml"),
      "version: 1\nproject: dynamic\napproval:\n  timeout_seconds: 120\n",
    );
    runInit(dir);
    expect(
      JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).hooks.PreToolUse[0]
        .hooks[0].timeout,
    ).toBe(130);

    // Increase policy timeout -> existing hook upgrades to 310.
    writeFileSync(
      join(dir, "agentgate.yaml"),
      "version: 1\nproject: dynamic\napproval:\n  timeout_seconds: 300\n",
    );
    runInit(dir);
    expect(
      JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).hooks.PreToolUse[0]
        .hooks[0].timeout,
    ).toBe(310);

    // Decrease policy timeout -> larger existing timeout (310) is preserved.
    writeFileSync(
      join(dir, "agentgate.yaml"),
      "version: 1\nproject: dynamic\napproval:\n  timeout_seconds: 30\n",
    );
    runInit(dir);
    expect(
      JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).hooks.PreToolUse[0]
        .hooks[0].timeout,
    ).toBe(310);
  });

  it("migrates multiple AgentGate hooks while leaving false-positive and non-command hooks untouched", () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          hooks: {
            PreToolUse: [
              {
                matcher: "Bash",
                hooks: [
                  { type: "command", command: "npx --no-install agentgate hook", timeout: 60 },
                  { type: "command", command: 'echo "agentgate hook"' },
                  { type: "prompt", command: "npx agentgate hook", prompt: "check" },
                ],
              },
              {
                matcher: "*",
                hooks: [
                  { type: "command", command: "agentgate", args: ["hook"] },
                  { type: "command", command: "grep agentgate hook README.md", timeout: 15 },
                ],
              },
            ],
          },
        },
        null,
        2,
      ),
    );

    runInit(dir);

    const parsed = JSON.parse(readFileSync(settingsPath, "utf8"));
    expect(parsed.hooks.PreToolUse).toHaveLength(2);
    expect(parsed.hooks.PreToolUse[0].hooks).toEqual([
      { type: "command", command: DIRECT_HOOK_COMMAND, timeout: 130 },
      { type: "command", command: 'echo "agentgate hook"' },
      { type: "prompt", command: "npx agentgate hook", prompt: "check" },
    ]);
    expect(parsed.hooks.PreToolUse[1].hooks).toEqual([
      { type: "command", command: "agentgate", args: ["hook"], timeout: 130 },
      { type: "command", command: "grep agentgate hook README.md", timeout: 15 },
    ]);
  });

  it("handles missing installations explicitly without claiming protection is active, and rejects unrelated agentgate package", () => {
    const dir = makeTempRepo();
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "app", private: true }));
    // Simulate unrelated `agentgate` package in node_modules (not `@srimanh/agentgate`)
    mkdirSync(join(dir, "node_modules", "agentgate", "dist", "cli"), { recursive: true });
    writeFileSync(
      join(dir, "node_modules", "agentgate", "package.json"),
      JSON.stringify({ name: "agentgate", version: "0.16.0" }),
    );
    writeFileSync(join(dir, "node_modules", "agentgate", "dist", "cli", "index.js"), "");

    expect(resolveLocalInstallation(dir).installed).toBe(false);
    expect(resolveLocalInstallation(dir).unrelatedAgentgateInstalled).toBe(true);

    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      runInit(dir, { installMissing: false });
    } finally {
      console.log = origLog;
    }

    const out = logs.join("\n");
    expect(out).not.toContain("Every agent in this repo is now guarded");
    expect(out).toContain("Policy protection is NOT active");
    expect(out).toContain('found unrelated "agentgate" package');
    const settings = JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"));
    expect(settings.hooks.PreToolUse[0].hooks[0].command).toBe(DIRECT_HOOK_COMMAND);
  });

  it("installs pinned @srimanh/agentgate into consumer devDependencies when package.json exists and verifies installation", () => {
    const dir = makeTempRepo();
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "consumer", private: true }));
    const installCalls: string[] = [];
    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      runInit(dir, {
        installRunner: (cwd, spec) => {
          installCalls.push(spec);
          mkdirSync(join(cwd, "node_modules", "@srimanh", "agentgate", "dist", "cli"), {
            recursive: true,
          });
          writeFileSync(
            join(cwd, "node_modules", "@srimanh", "agentgate", "package.json"),
            JSON.stringify({ name: "@srimanh/agentgate", version: "0.1.0" }),
          );
          writeFileSync(
            join(cwd, "node_modules", "@srimanh", "agentgate", "dist", "cli", "index.js"),
            "",
          );
          return true;
        },
      });
    } finally {
      console.log = origLog;
    }

    expect(installCalls).toEqual(["@srimanh/agentgate@0.1.0"]);
    expect(logs.join("\n")).toContain("Every agent in this repo is now guarded");
    const settings = JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"));
    expect(settings.hooks.PreToolUse[0].hooks[0].command).toBe(DIRECT_HOOK_COMMAND);
  });

  it("preserves PostToolUse, unrelated PreToolUse matchers, other hooks, and unrelated top-level settings on legacy migration", () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          env: { CUSTOM_FLAG: "keep-me" },
          permissions: { allow: ["Read(**)"] },
          hooks: {
            PostToolUse: [{ matcher: "Write", hooks: [{ type: "command", command: "npm test" }] }],
            PreToolUse: [
              {
                matcher: "Bash|Write",
                hooks: [
                  { type: "command", command: "npx agentgate hook", timeout: 1200 },
                  { type: "command", command: "echo user-pre-hook", timeout: 45 },
                ],
              },
              {
                matcher: "Edit",
                hooks: [{ type: "command", command: "prettier --check ." }],
              },
            ],
          },
        },
        null,
        2,
      ),
    );

    runInit(dir, { installMissing: false });
    const migrated = JSON.parse(readFileSync(settingsPath, "utf8"));
    expect(migrated).toEqual({
      env: { CUSTOM_FLAG: "keep-me" },
      permissions: { allow: ["Read(**)"] },
      hooks: {
        PostToolUse: [{ matcher: "Write", hooks: [{ type: "command", command: "npm test" }] }],
        PreToolUse: [
          {
            matcher: "Bash|Write",
            hooks: [
              { type: "command", command: DIRECT_HOOK_COMMAND, timeout: 1200 },
              { type: "command", command: "echo user-pre-hook", timeout: 45 },
            ],
          },
          {
            matcher: "Edit",
            hooks: [{ type: "command", command: "prettier --check ." }],
          },
        ],
      },
    });
  });

  it("preserves ambiguous wrapped legacy hooks without deleting user commands or duplicating entries", () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          hooks: {
            PreToolUse: [
              {
                matcher: "Bash",
                hooks: [
                  {
                    type: "command",
                    command: "echo audit && npx agentgate hook",
                    timeout: 200,
                  },
                ],
              },
            ],
          },
        },
        null,
        2,
      ),
    );

    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      runInit(dir, { installMissing: false });
    } finally {
      console.log = origLog;
    }

    const parsed = JSON.parse(readFileSync(settingsPath, "utf8"));
    expect(parsed.hooks.PreToolUse).toHaveLength(1);
    expect(parsed.hooks.PreToolUse[0].hooks[0]).toEqual({
      type: "command",
      command: "echo audit && npx agentgate hook",
      timeout: 200,
    });
    expect(logs.join("\n")).toContain("custom/wrapped AgentGate hook preserved");
  });

  it("warns that manual action is required instead of claiming protection is active when wrapped legacy hooks remain alongside local install", () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    mkdirSync(join(dir, "node_modules", "@srimanh", "agentgate", "dist", "cli"), {
      recursive: true,
    });
    writeFileSync(
      join(dir, "node_modules", "@srimanh", "agentgate", "package.json"),
      JSON.stringify({ name: "@srimanh/agentgate", version: "0.1.0" }),
    );
    writeFileSync(
      join(dir, "node_modules", "@srimanh", "agentgate", "dist", "cli", "index.js"),
      "",
    );
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(
      settingsPath,
      JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              matcher: "Bash",
              hooks: [
                {
                  type: "command",
                  command: "echo audit && npx agentgate hook",
                  timeout: 200,
                },
              ],
            },
          ],
        },
      }),
    );

    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      runInit(dir);
    } finally {
      console.log = origLog;
    }

    const out = logs.join("\n");
    expect(out).toContain("custom/wrapped AgentGate hook preserved");
    expect(out).toContain("Manual action required:");
    expect(out).not.toContain("Every agent in this repo is now guarded");
  });

  it.each([
    ["malformed YAML syntax", "project: [unclosed SECRET_TOKEN\n"],
    ["excessive YAML aliases", "a: &a [1, 2]\nb: *a\nc: *a\n".repeat(40)],
    ["non-object YAML root", "- just-a-list\n"],
    ["empty YAML root", "# only comments\n"],
    ["null approval section", "version: 1\napproval: null\n"],
    ["array approval section", "version: 1\napproval: [120]\n"],
    ["string timeout_seconds", 'version: 1\napproval:\n  timeout_seconds: "120" SECRET_TOKEN\n'],
    ["boolean timeout_seconds", "version: 1\napproval:\n  timeout_seconds: true\n"],
    ["null timeout_seconds", "version: 1\napproval:\n  timeout_seconds: null\n"],
    ["zero timeout_seconds", "version: 1\napproval:\n  timeout_seconds: 0\n"],
    ["negative timeout_seconds", "version: 1\napproval:\n  timeout_seconds: -5\n"],
    ["non-finite timeout_seconds", "version: 1\napproval:\n  timeout_seconds: .inf\n"],
    [
      "unsafe max integer timeout_seconds",
      "version: 1\napproval:\n  timeout_seconds: 9007199254740991\n",
    ],
    ["extreme float timeout_seconds", "version: 1\napproval:\n  timeout_seconds: 1e308\n"],
  ])(
    "rejects invalid agentgate.yaml (%s) without writing settings or leaking YAML",
    (_label, rawYaml) => {
      const dir = makeTempRepo();
      writeFileSync(join(dir, "agentgate.yaml"), rawYaml);

      let thrown: unknown;
      try {
        runInit(dir);
      } catch (e) {
        thrown = e;
      }

      expect(thrown).toBeInstanceOf(InitError);
      expect((thrown as Error).message).not.toContain("SECRET_TOKEN");
      expect(existsSync(join(dir, ".claude", "settings.json"))).toBe(false);
      expect(readFileSync(join(dir, "agentgate.yaml"), "utf8")).toBe(rawYaml);
    },
  );

  it.each([
    ["malformed JSON", "{broken json SECRET_TOKEN"],
    ["null settings", "null"],
    ["array settings", "[]"],
    ["invalid hooks type", JSON.stringify({ hooks: "bad" })],
    ["invalid PreToolUse type", JSON.stringify({ hooks: { PreToolUse: {} } })],
    ["invalid PreToolUse entry", JSON.stringify({ hooks: { PreToolUse: ["bad-entry"] } })],
    [
      "invalid nested hooks array",
      JSON.stringify({ hooks: { PreToolUse: [{ matcher: "*", hooks: "nope" }] } }),
    ],
  ])("rejects %s without modifying files or leaking contents", (_label, raw) => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(settingsPath, raw);

    let thrown: unknown;
    try {
      runInit(dir);
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBeInstanceOf(InitError);
    expect((thrown as Error).message).not.toContain("SECRET_TOKEN");
    expect(readFileSync(settingsPath, "utf8")).toBe(raw);
    expect(existsSync(join(dir, "agentgate.yaml"))).toBe(false);
  });

  it("built CLI exits non-zero with clean stderr on malformed settings JSON", () => {
    const dir = makeTempRepo();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const raw = "{not-json";
    writeFileSync(join(dir, ".claude", "settings.json"), raw);

    const res = runBuiltCli(dir, ["init"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("agentgate: .claude/settings.json contains invalid JSON");
    expect(res.stderr).not.toContain("SyntaxError");
    expect(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).toBe(raw);
    expect(existsSync(join(dir, "agentgate.yaml"))).toBe(false);
  });

  it("built CLI exits non-zero with sanitized stderr on invalid approval timeout without creating settings", () => {
    const dir = makeTempRepo();
    const rawYaml = 'version: 1\napproval:\n  timeout_seconds: "SECRET_BAD"\n';
    writeFileSync(join(dir, "agentgate.yaml"), rawYaml);

    const res = runBuiltCli(dir, ["init"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('agentgate: agentgate.yaml: "approval.timeout_seconds"');
    expect(res.stderr).not.toContain("SECRET_BAD");
    expect(existsSync(join(dir, ".claude", "settings.json"))).toBe(false);
    expect(readFileSync(join(dir, "agentgate.yaml"), "utf8")).toBe(rawYaml);
  });

  it("built CLI configures custom timeout, migrates existing settings, and stays idempotent", () => {
    const dir = makeTempRepo();
    writeFileSync(
      join(dir, "agentgate.yaml"),
      "version: 1\nproject: cli-built\napproval:\n  timeout_seconds: 300\n",
    );
    mkdirSync(join(dir, ".claude"), { recursive: true });
    const settingsPath = join(dir, ".claude", "settings.json");
    writeFileSync(
      settingsPath,
      JSON.stringify({
        hooks: {
          PreToolUse: [
            { matcher: "*", hooks: [{ type: "command", command: "npx agentgate hook" }] },
          ],
        },
      }),
    );

    const first = runBuiltCli(dir, ["init"]);
    expect(first.status).toBe(0);
    const afterFirst = readFileSync(settingsPath, "utf8");
    expect(JSON.parse(afterFirst).hooks.PreToolUse[0].hooks[0].timeout).toBe(310);

    const second = runBuiltCli(dir, ["init"]);
    expect(second.status).toBe(0);
    expect(readFileSync(settingsPath, "utf8")).toBe(afterFirst);
  });

  it("built CLI runs init and handles simulated PreToolUse payloads end to end", () => {
    const dir = makeTempRepo();
    const initRes = runBuiltCli(dir, ["init"]);
    expect(initRes.status).toBe(0);

    const cases = [
      {
        label: "safe shell",
        payload: { session_id: "s1", tool_name: "Bash", tool_input: { command: "ls -la" } },
        expectedDecision: "allow",
        expectedRule: "default",
      },
      {
        label: "safe SQL SELECT",
        payload: {
          session_id: "s1",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "SELECT count(*) FROM users" },
        },
        expectedDecision: "allow",
        expectedRule: "default",
      },
      {
        label: "rm -rf blocked",
        payload: { session_id: "s1", tool_name: "Bash", tool_input: { command: "rm -rf ./tmp" } },
        expectedDecision: "deny",
        expectedRule: "shell.rm-rf",
      },
      {
        label: "DROP TABLE blocked",
        payload: {
          session_id: "s1",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DROP TABLE users" },
        },
        expectedDecision: "deny",
        expectedRule: "sql.no-drop",
      },
      {
        label: "filtered prod mutation asks",
        payload: {
          session_id: "s1",
          tool_name: "mcp__prod-db__query",
          tool_input: { sql: "DELETE FROM users WHERE id = 1" },
        },
        expectedDecision: "ask",
        expectedRule: "prod.approval",
      },
    ];

    for (const tc of cases) {
      const res = runBuiltCli(dir, ["hook"], JSON.stringify(tc.payload));
      expect(res.status, tc.label).toBe(0);
      expect(res.stderr, tc.label).toBe("");
      const parsed = JSON.parse(res.stdout);
      expect(parsed.hookSpecificOutput.hookEventName).toBe("PreToolUse");
      expect(parsed.hookSpecificOutput.permissionDecision).toBe(tc.expectedDecision);
      expect(parsed.hookSpecificOutput.permissionDecisionReason).toContain(`[${tc.expectedRule}]`);
    }

    // Malformed stdin JSON fails safe to ask
    const badJsonRes = runBuiltCli(dir, ["hook"], "{bad json");
    expect(badJsonRes.status).toBe(0);
    expect(badJsonRes.stderr).toBe("");
    const badJsonOut = JSON.parse(badJsonRes.stdout);
    expect(badJsonOut.hookSpecificOutput.permissionDecision).toBe("ask");
    expect(badJsonOut.hookSpecificOutput.permissionDecisionReason).toContain("[agentgate.error]");

    // Malformed local agentgate.yaml fails safe to ask
    writeFileSync(join(dir, "agentgate.yaml"), "version: 99\n");
    const badPolicyRes = runBuiltCli(
      dir,
      ["hook"],
      JSON.stringify({ session_id: "s1", tool_name: "Bash", tool_input: { command: "ls" } }),
    );
    expect(badPolicyRes.status).toBe(0);
    expect(badPolicyRes.stderr).toBe("");
    const badPolicyOut = JSON.parse(badPolicyRes.stdout);
    expect(badPolicyOut.hookSpecificOutput.permissionDecision).toBe("ask");
    expect(badPolicyOut.hookSpecificOutput.permissionDecisionReason).toContain("[agentgate.error]");

    // Missing agentgate.yaml falls back cleanly to bundled default template
    rmSync(join(dir, "agentgate.yaml"));
    const fallbackRes = runBuiltCli(
      dir,
      ["hook"],
      JSON.stringify({ session_id: "s1", tool_name: "Bash", tool_input: { command: "rm -rf /" } }),
    );
    expect(fallbackRes.status).toBe(0);
    expect(fallbackRes.stderr).toBe("");
    const fallbackOut = JSON.parse(fallbackRes.stdout);
    expect(fallbackOut.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(fallbackOut.hookSpecificOutput.permissionDecisionReason).toContain("[shell.rm-rf]");
  });
});
