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

type HookSubcommand = "hook" | "observe";

const HOOK_TIMEOUT_MARGIN_SECONDS = 10;
const OBSERVE_MATCHER = "WebFetch|mcp__github__.*";
const PROJECT_DIR = '"${CLAUDE_PROJECT_DIR:-.}"';
const LOCAL_CLI = "./node_modules/.bin/agentgate";
const MISSING_CLI = "AgentGate executable missing; reinstall before continuing.";

// Historical wrappers are matched exactly so custom commands aren't rewritten.
function legacyUnrootedCommand(subcommand: HookSubcommand): string {
  const local = '"${CLAUDE_PROJECT_DIR:-.}/node_modules/.bin/agentgate"';
  return `if [ -x ${local} ]; then exec ${local} ${subcommand}; else exec agentgate ${subcommand}; fi`;
}

function rootedExecCommand(subcommand: HookSubcommand): string {
  return `cd ${PROJECT_DIR} || exit 2; if [ -x ${LOCAL_CLI} ]; then exec ${LOCAL_CLI} ${subcommand}; elif command -v agentgate >/dev/null 2>&1; then exec agentgate ${subcommand}; else echo '${MISSING_CLI}' >&2; exit 2; fi`;
}

const LEGACY_PRE_TOOL_USE_COMMAND = [
  `agentgate_block() { printf '%s\\n' "$1" >&2; exit 2; }`,
  `CDPATH= cd ${PROJECT_DIR} >/dev/null || agentgate_block 'AgentGate could not enter the project directory.'`,
  `if [ -x ${LOCAL_CLI} ]; then agentgate_cli=${LOCAL_CLI}; elif command -v agentgate >/dev/null 2>&1; then agentgate_cli=agentgate; else agentgate_block '${MISSING_CLI}'; fi`,
  `if agentgate_output=$(exec "$agentgate_cli" hook); then printf '%s' "$agentgate_output"; else agentgate_block 'AgentGate hook failed; repair the installation before continuing.'; fi`,
].join("\n");
// Claude treats exit 2 as blocking. A successful subprocess must return either
// the explicit no-op marker or a valid Claude PreToolUse decision.
const VALIDATE_HOOK_OUTPUT = [
  'const output = require("node:fs").readFileSync(0, "utf8");',
  'if (output === "AGENTGATE_NO_DECISION_V1") process.exit(0);',
  "try {",
  "const {hookSpecificOutput: h} = JSON.parse(output);",
  'if (h.hookEventName !== "PreToolUse" || !["allow", "ask", "deny"].includes(h.permissionDecision) || typeof h.permissionDecisionReason !== "string") process.exit(1);',
  "process.stdout.write(JSON.stringify({hookSpecificOutput: {hookEventName: h.hookEventName, permissionDecision: h.permissionDecision, permissionDecisionReason: h.permissionDecisionReason}}));",
  "} catch { process.exit(1); }",
].join(" ");
const PRE_TOOL_USE_COMMAND = [
  ...LEGACY_PRE_TOOL_USE_COMMAND.split("\n").slice(0, 3),
  `agentgate_output=$(exec "$agentgate_cli" hook --launcher-v1) || agentgate_block 'AgentGate hook failed; repair the installation before continuing.'`,
  `printf '%s' "$agentgate_output" | node -e '${VALIDATE_HOOK_OUTPUT}' || agentgate_block 'AgentGate hook returned invalid output; repair the installation before continuing.'`,
].join("\n");
const OBSERVE_COMMAND = rootedExecCommand("observe");
const GENERATED_COMMANDS: Record<HookSubcommand, ReadonlySet<string>> = {
  hook: new Set([
    "npx agentgate hook",
    legacyUnrootedCommand("hook"),
    rootedExecCommand("hook"),
    LEGACY_PRE_TOOL_USE_COMMAND,
    PRE_TOOL_USE_COMMAND,
  ]),
  observe: new Set(["agentgate observe", legacyUnrootedCommand("observe"), OBSERVE_COMMAND]),
};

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

function isAgentGateSegment(tokens: string[], subcommand: HookSubcommand): boolean {
  let i = 0;
  // Skip leading inline environment variable assignments (e.g. AGENTGATE_PROJECT=x npx ...).
  while (i < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=.*/.test(tokens[i]!)) {
    i++;
  }
  if (tokens[i] === "exec") i++;
  const cmd = tokens[i];
  if (!cmd) return false;
  const bin = cliBasename(cmd);
  const isInvocationAt = (idx: number) =>
    Boolean(
      tokens[idx] && cliBasename(tokens[idx]!) === "agentgate" && tokens[idx + 1] === subcommand,
    );

  if (bin === "agentgate") return tokens[i + 1] === subcommand;
  if (bin === "npx" || bin === "bunx" || bin === "pnpx") {
    let j = i + 1;
    while (j < tokens.length && tokens[j]!.startsWith("-")) {
      const flag = tokens[j]!;
      j++;
      if (flag === "--") break;
      if (!RUNNER_FLAG_ALLOWLIST.has(flag)) return false;
    }
    return isInvocationAt(j);
  }
  if ((bin === "npm" || bin === "pnpm") && tokens[i + 1] === "exec") {
    return isInvocationAt(tokens[i + 2] === "--" ? i + 3 : i + 2);
  }
  if (bin === "yarn" || bin === "bun") {
    const j = tokens[i + 1] === "exec" || tokens[i + 1] === "x" ? i + 2 : i + 1;
    return isInvocationAt(j);
  }
  if (bin === "node") {
    const script = tokens[i + 1];
    return Boolean(
      script &&
      /(^|[/\\])agentgate[/\\]dist[/\\]cli[/\\]index\.js$/i.test(script) &&
      tokens[i + 2] === subcommand,
    );
  }
  return false;
}

type CommandHook = Record<string, unknown> & { command: string };

function isCommandHook(hook: unknown): hook is CommandHook {
  return isPlainObject(hook) && hook.type === "command" && typeof hook.command === "string";
}

function isGeneratedCommand(hook: CommandHook, subcommand: HookSubcommand): boolean {
  return hook.args === undefined && GENERATED_COMMANDS[subcommand].has(hook.command);
}

/** Identify recognizable custom invocations without matching echo or grep arguments. */
function invokesAgentGate(hook: CommandHook, subcommand: HookSubcommand): boolean {
  // Claude Code exec-form hooks pass `command` as executable + `args` array.
  if (hook.args !== undefined) {
    if (!Array.isArray(hook.args) || !hook.args.every((a) => typeof a === "string")) {
      return false;
    }
    return isAgentGateSegment([hook.command, ...hook.args], subcommand);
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
    if (isAgentGateSegment(segment, subcommand)) return true;
    segment = [];
  }
  return isAgentGateSegment(segment, subcommand);
}

/** Recognize a guarded project-root cd before a simple custom invocation. */
function hasProjectRootGuard(hook: CommandHook, subcommand: HookSubcommand): boolean {
  if (hook.args !== undefined) return false;
  const prefix =
    /^\s*(?:CDPATH=\s+)?cd\s+(?:--\s+)?"(?:\$CLAUDE_PROJECT_DIR|\$\{CLAUDE_PROJECT_DIR(?::-\.)?\})"\s*(?:&&|\|\|\s*exit\s+[1-9][0-9]*\s*;)/;
  const match = prefix.exec(hook.command);
  if (!match) return false;
  const suffix = hook.command.slice(match[0].length).trim();
  // shell-quote tokenizes newlines as whitespace, not command separators.
  if (suffix.includes("\n")) return false;
  try {
    const invocation = parseShell(suffix);
    return (
      invocation.every((token) => typeof token === "string") &&
      isAgentGateSegment(invocation, subcommand)
    );
  } catch {
    return false;
  }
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
  let hasUnrootedCustomHook = false;
  let settingsChanged = false;
  let customPre = 0;
  let generatedPre = 0;
  let customPost = 0;
  let generatedPost = 0;
  // Only collapse generated hooks with the same matcher and semantics. Keep
  // entries with extra Claude settings and all custom commands intact.
  const dedupe = (entries: unknown[], mode: HookSubcommand) => {
    const byMatcher = new Map<string, CommandHook>();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (
        !isPlainObject(entry) ||
        !Array.isArray(entry.hooks) ||
        Object.keys(entry).some((key) => key !== "matcher" && key !== "hooks")
      )
        continue;
      const matcher = typeof entry.matcher === "string" ? entry.matcher : "";
      const remaining = entry.hooks.filter((hook) => {
        if (
          !isCommandHook(hook) ||
          !isGeneratedCommand(hook, mode) ||
          Object.keys(hook).some((key) => key !== "type" && key !== "command" && key !== "timeout")
        )
          return true;
        const previous = byMatcher.get(matcher);
        if (!previous) {
          byMatcher.set(matcher, hook);
          return true;
        }
        if (
          typeof hook.timeout === "number" &&
          (!isValidHookTimeout(previous.timeout) || hook.timeout > Number(previous.timeout))
        ) {
          previous.timeout = hook.timeout;
        }
        settingsChanged = true;
        return false;
      });
      if (remaining.length === entry.hooks.length) continue;
      if (remaining.length) entry.hooks = remaining;
      else entries.splice(i--, 1);
    }
  };
  dedupe(existingPreToolUse, "hook");
  for (const entry of existingPreToolUse) {
    if (!isPlainObject(entry) || !Array.isArray(entry.hooks)) continue;
    for (const hook of entry.hooks) {
      if (!isCommandHook(hook)) continue;
      if (isGeneratedCommand(hook, "hook")) {
        generatedPre++;
        if (hook.command !== PRE_TOOL_USE_COMMAND) {
          hook.command = PRE_TOOL_USE_COMMAND;
          settingsChanged = true;
        }
      } else if (invokesAgentGate(hook, "hook")) {
        customPre++;
        hasUnrootedCustomHook ||= !hasProjectRootGuard(hook, "hook");
      } else {
        continue;
      }
      foundAgentGateHook = true;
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
      hooks: [{ type: "command", command: PRE_TOOL_USE_COMMAND, timeout: requiredTimeout }],
    });
    settingsChanged = true;
  }

  const hooks = (settings.hooks ??= {}) as Record<string, unknown>;
  const postToolUse = (hooks.PostToolUse ??= []) as unknown[];
  dedupe(postToolUse, "observe");
  let hasObserver = false;
  for (const entry of postToolUse) {
    if (!isPlainObject(entry) || !Array.isArray(entry.hooks)) continue;
    for (const hook of entry.hooks) {
      if (!isCommandHook(hook)) continue;
      if (isGeneratedCommand(hook, "observe")) {
        generatedPost++;
        if (hook.command !== OBSERVE_COMMAND) {
          hook.command = OBSERVE_COMMAND;
          settingsChanged = true;
        }
        if (entry.matcher === OBSERVE_MATCHER) hasObserver = true;
      } else if (invokesAgentGate(hook, "observe")) {
        customPost++;
        hasUnrootedCustomHook ||= !hasProjectRootGuard(hook, "observe");
      }
    }
  }
  if (!hasObserver) {
    generatedPost++;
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

  if (hasUnrootedCustomHook) {
    console.warn(
      "Warning: retained custom AgentGate hooks without a recognized CLAUDE_PROJECT_DIR guard. Ensure they run from the project root so they use the correct policy and session state.",
    );
  }
  if (
    (customPre && customPre + generatedPre > 1) ||
    (customPost && customPost + generatedPost > 1)
  ) {
    console.warn(
      "Warning: retained potentially overlapping AgentGate hooks. Review matchers to avoid duplicate checks or notifications.",
    );
  }
  console.log("\nDone. Commit agentgate.yaml and .claude/settings.json.");
}
