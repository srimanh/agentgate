/**
 * `agentgate init`: protect a repository in one command.
 * Idempotent: running it twice changes nothing.
 */
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { parse as parseShell } from "shell-quote";
import { parseDocument } from "yaml";
import { templatePath } from "../policy.js";
import { DEFAULT_APPROVAL_TIMEOUT_SECONDS } from "./approval.js";

const HOOK_TIMEOUT_MARGIN_SECONDS = 10;
const OBSERVE_MATCHER = "WebFetch|mcp__github__.*";
// New hooks use the same resolver, with no registry fallback. Claude sets
// CLAUDE_PROJECT_DIR even when the tool itself runs from a nested directory.
const OBSERVE_COMMAND = hookCommand("observe");

function hookCommand(subcommand: "hook" | "observe"): string {
  const local = "./node_modules/.bin/agentgate";
  return `cd "\${CLAUDE_PROJECT_DIR:-.}" || exit 2; if [ -x ${local} ]; then exec ${local} ${subcommand}; elif command -v agentgate >/dev/null 2>&1; then exec agentgate ${subcommand}; else echo 'AgentGate executable missing; reinstall before continuing.' >&2; exit 2; fi`;
}
function hasInstalledCli(cwd: string): boolean {
  return [
    join(cwd, "node_modules", ".bin", "agentgate"),
    ...(process.env.PATH ?? "")
      .split(delimiter)
      .filter(Boolean)
      .map((dir) => resolve(cwd, dir, "agentgate")),
  ].some((candidate) => {
    try {
      accessSync(candidate, constants.X_OK);
      const isTemporary = (path: string) => /(?:^|[/\\])_npx(?:[/\\]|$)/.test(path);
      return (
        !isTemporary(candidate) &&
        !isTemporary(realpathSync(candidate)) &&
        statSync(candidate).isFile()
      );
    } catch {
      return false;
    }
  });
}

const RUNNER_FLAG_ALLOWLIST = new Set([
  "-y",
  "--yes",
  "-q",
  "--quiet",
  "--no-install",
  "--offline",
  "--prefer-offline",
]);

/** User-facing initialization error (printed cleanly without a stack trace). */
export class InitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InitError";
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

const isValidHookTimeout = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0;

function cliBasename(token: string): string {
  const idx = Math.max(token.lastIndexOf("/"), token.lastIndexOf("\\"));
  const base = idx >= 0 ? token.slice(idx + 1) : token;
  return base.replace(/\.(cmd|exe|bat)$/i, "").toLowerCase();
}

function isAgentGateSegment(tokens: string[]): boolean {
  let i = 0;
  // Skip leading inline environment variable assignments (e.g. AGENTGATE_PROJECT=x npx ...).
  while (i < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=.*/.test(tokens[i]!)) {
    i++;
  }
  const cmd = tokens[i];
  if (!cmd) return false;
  const bin = cliBasename(cmd);
  const isHookAt = (idx: number) =>
    Boolean(tokens[idx] && cliBasename(tokens[idx]!) === "agentgate" && tokens[idx + 1] === "hook");

  if (bin === "agentgate") return tokens[i + 1] === "hook";
  if (bin === "npx" || bin === "bunx" || bin === "pnpx") {
    let j = i + 1;
    while (j < tokens.length && tokens[j]!.startsWith("-")) {
      const flag = tokens[j]!;
      j++;
      if (flag === "--") break;
      if (!RUNNER_FLAG_ALLOWLIST.has(flag)) return false;
    }
    return isHookAt(j);
  }
  if ((bin === "npm" || bin === "pnpm") && tokens[i + 1] === "exec") {
    return isHookAt(tokens[i + 2] === "--" ? i + 3 : i + 2);
  }
  if (bin === "yarn" || bin === "bun") {
    const j = tokens[i + 1] === "exec" || tokens[i + 1] === "x" ? i + 2 : i + 1;
    return isHookAt(j);
  }
  if (bin === "node") {
    const script = tokens[i + 1];
    return Boolean(
      script &&
      /(^|[/\\])agentgate[/\\]dist[/\\]cli[/\\]index\.js$/i.test(script) &&
      tokens[i + 2] === "hook",
    );
  }
  return false;
}

/**
 * Identify actual AgentGate PreToolUse command hooks without matching unrelated
 * commands (such as `echo "agentgate hook"`) or non-command hooks.
 */
function isAgentGateCommandHook(hook: unknown): hook is Record<string, unknown> {
  if (!isPlainObject(hook) || hook.type !== "command" || typeof hook.command !== "string") {
    return false;
  }

  if (hook.args === undefined && hook.command === hookCommand("hook")) return true;

  // Claude Code exec-form hooks pass `command` as executable + `args` array.
  if (hook.args !== undefined) {
    if (!Array.isArray(hook.args) || !hook.args.every((a) => typeof a === "string")) {
      return false;
    }
    return isAgentGateSegment([hook.command, ...hook.args]);
  }

  let parsed: ReturnType<typeof parseShell>;
  try {
    parsed = parseShell(hook.command);
  } catch {
    return false;
  }

  let segment: string[] = [];
  for (const entry of parsed) {
    if (typeof entry === "string") {
      segment.push(entry);
      continue;
    }
    if ("comment" in entry) continue;
    if ("op" in entry && entry.op === "glob") {
      segment.push(entry.pattern);
      continue;
    }
    if (isAgentGateSegment(segment)) return true;
    segment = [];
  }
  return isAgentGateSegment(segment);
}

/**
 * Read `approval.timeout_seconds` safely from `agentgate.yaml` (or the bundled
 * template) without invoking the full rules engine. Defaults to 120s only when
 * `approval` or `approval.timeout_seconds` is absent, preserving minimal custom policies.
 */
function readApprovalTimeoutSeconds(yamlFile: string): number {
  let content: string;
  try {
    content = readFileSync(yamlFile, "utf8");
  } catch {
    throw new InitError("could not read agentgate.yaml");
  }

  const doc = parseDocument(content);
  if (doc.errors.length > 0) {
    throw new InitError(
      "agentgate.yaml contains invalid YAML; fix it before running agentgate init",
    );
  }

  let raw: unknown;
  try {
    raw = doc.toJS({ maxAliasCount: 100 });
  } catch {
    throw new InitError(
      "agentgate.yaml contains invalid YAML; fix it before running agentgate init",
    );
  }

  if (!isPlainObject(raw)) {
    throw new InitError("agentgate.yaml must contain a YAML mapping");
  }

  if (raw.approval === undefined) return DEFAULT_APPROVAL_TIMEOUT_SECONDS;
  if (!isPlainObject(raw.approval)) {
    throw new InitError('agentgate.yaml: "approval" must be a YAML mapping');
  }

  const timeout = raw.approval.timeout_seconds;
  if (timeout === undefined) return DEFAULT_APPROVAL_TIMEOUT_SECONDS;
  if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout <= 0) {
    throw new InitError('agentgate.yaml: "approval.timeout_seconds" must be a positive number');
  }
  return timeout;
}

function computeHookTimeoutSeconds(approvalTimeoutSeconds: number): number {
  const hookTimeout = Math.ceil(approvalTimeoutSeconds) + HOOK_TIMEOUT_MARGIN_SECONDS;
  if (!isValidHookTimeout(hookTimeout) || hookTimeout <= approvalTimeoutSeconds) {
    throw new InitError(
      'agentgate.yaml: "approval.timeout_seconds" is too large to configure a valid hook timeout',
    );
  }
  return hookTimeout;
}

/**
 * Parse and validate an existing `.claude/settings.json` before touching any
 * project files so failed runs leave the repository completely unchanged.
 */
function readExistingSettings(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new InitError(
      ".claude/settings.json contains invalid JSON; fix or remove it before running agentgate init",
    );
  }
  if (!isPlainObject(parsed)) {
    throw new InitError(".claude/settings.json must contain a JSON object");
  }
  if (parsed.hooks !== undefined) {
    if (!isPlainObject(parsed.hooks)) {
      throw new InitError('.claude/settings.json: "hooks" must be a JSON object');
    }
    if (parsed.hooks.PostToolUse !== undefined && !Array.isArray(parsed.hooks.PostToolUse)) {
      throw new InitError('.claude/settings.json: "hooks.PostToolUse" must be an array');
    }
    if (parsed.hooks.PreToolUse !== undefined) {
      if (!Array.isArray(parsed.hooks.PreToolUse)) {
        throw new InitError('.claude/settings.json: "hooks.PreToolUse" must be an array');
      }
      for (const entry of parsed.hooks.PreToolUse) {
        if (!isPlainObject(entry) || (entry.hooks !== undefined && !Array.isArray(entry.hooks))) {
          throw new InitError(
            '.claude/settings.json: each "hooks.PreToolUse" entry must be an object with a "hooks" array',
          );
        }
      }
    }
  }
  return parsed;
}

/** CLI-1 / CLI-2 / CLI-8: one command to protect a repo. */
export function runInit(cwd = process.cwd()): void {
  const dir = join(cwd, ".claude");
  const file = join(dir, "settings.json");
  // Validate existing Claude settings and policy approval timeout before writing any files.
  const settings = readExistingSettings(file);

  const yamlPath = join(cwd, "agentgate.yaml");
  const hasYaml = existsSync(yamlPath);
  const approvalTimeoutSeconds = readApprovalTimeoutSeconds(hasYaml ? yamlPath : templatePath());
  const requiredTimeout = computeHookTimeoutSeconds(approvalTimeoutSeconds);
  if (!hasInstalledCli(cwd)) {
    throw new InitError(
      "install AgentGate in this repo or on PATH before running init; a temporary runner install is not sufficient",
    );
  }

  if (!hasYaml) {
    copyFileSync(templatePath(), yamlPath);
    console.log("- created agentgate.yaml");
  } else console.log("• agentgate.yaml already exists");

  const existingHooks = isPlainObject(settings.hooks) ? settings.hooks : undefined;
  const existingPreToolUse = Array.isArray(existingHooks?.PreToolUse)
    ? existingHooks.PreToolUse
    : [];

  let foundAgentGateHook = false;
  let settingsChanged = false;
  for (const entry of existingPreToolUse) {
    if (!isPlainObject(entry) || !Array.isArray(entry.hooks)) continue;
    for (const hook of entry.hooks) {
      if (!isAgentGateCommandHook(hook)) continue;
      foundAgentGateHook = true;
      if (hook.args === undefined && hook.command === "npx agentgate hook") {
        hook.command = hookCommand("hook");
        settingsChanged = true;
      }
      if (!isValidHookTimeout(hook.timeout) || hook.timeout < requiredTimeout) {
        hook.timeout = requiredTimeout;
        settingsChanged = true;
      }
    }
  }

  if (!foundAgentGateHook) {
    const hooks = (settings.hooks ??= {}) as Record<string, unknown>;
    const preToolUse = (hooks.PreToolUse ??= []) as unknown[];
    preToolUse.push({
      matcher: "*",
      hooks: [{ type: "command", command: hookCommand("hook"), timeout: requiredTimeout }],
    });
    settingsChanged = true;
  }

  const hooks = (settings.hooks ??= {}) as Record<string, unknown>;
  const postToolUse = (hooks.PostToolUse ??= []) as unknown[];
  for (const entry of postToolUse) {
    if (!isPlainObject(entry) || entry.matcher !== OBSERVE_MATCHER || !Array.isArray(entry.hooks))
      continue;
    for (const hook of entry.hooks) {
      if (
        isPlainObject(hook) &&
        hook.type === "command" &&
        hook.args === undefined &&
        hook.command === "agentgate observe"
      ) {
        hook.command = OBSERVE_COMMAND;
        settingsChanged = true;
      }
    }
  }
  const hasObserver = postToolUse.some(
    (entry) =>
      isPlainObject(entry) &&
      entry.matcher === OBSERVE_MATCHER &&
      Array.isArray(entry.hooks) &&
      entry.hooks.some(
        (hook) =>
          isPlainObject(hook) && hook.type === "command" && hook.command === OBSERVE_COMMAND,
      ),
  );
  if (!hasObserver) {
    postToolUse.push({
      matcher: OBSERVE_MATCHER,
      hooks: [{ type: "command", command: OBSERVE_COMMAND, timeout: 5 }],
    });
    settingsChanged = true;
  }

  if (settingsChanged) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
    console.log("- configured AgentGate hooks in .claude/settings.json");
  } else {
    console.log("• hook already installed");
  }

  console.log(
    "\nDone. Commit agentgate.yaml and .claude/settings.json. Every agent in this repo is now guarded.",
  );
}
