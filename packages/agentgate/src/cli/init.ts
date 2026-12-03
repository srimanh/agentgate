/**
 * `agentgate init`: protect a repository in one command.
 * Idempotent: running it twice changes nothing.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseShell } from "shell-quote";
import { parseDocument } from "yaml";
import { templatePath } from "../policy.js";
import { DEFAULT_APPROVAL_TIMEOUT_SECONDS } from "./approval.js";

const PACKAGE_NAME = "@srimanh/agentgate";
export const DIRECT_HOOK_COMMAND = "node node_modules/@srimanh/agentgate/dist/cli/index.js hook";
export const MONOREPO_HOOK_COMMAND = "node packages/agentgate/dist/cli/index.js hook";
const HOOK_TIMEOUT_MARGIN_SECONDS = 10;
const RUNNER_FLAG_ALLOWLIST = new Set([
  "-y",
  "--yes",
  "-q",
  "--quiet",
  "--no-install",
  "--offline",
  "--prefer-offline",
]);

export interface InitOptions {
  installMissing?: boolean;
  packageSource?: string;
  installRunner?: (cwd: string, packageSpec: string) => boolean;
}

interface PackageMeta {
  name: string;
  version: string;
}

interface LocalInstallState {
  installed: boolean;
  hookCommand: string;
  unrelatedAgentgateInstalled: boolean;
}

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

function readJsonObject(file: string): Record<string, unknown> | null {
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readOwnPackageMeta(): PackageMeta {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const rel of ["../../package.json", "../../../package.json"]) {
    const obj = readJsonObject(join(here, rel));
    if (obj && typeof obj.name === "string" && typeof obj.version === "string") {
      return { name: obj.name, version: obj.version };
    }
  }
  return { name: PACKAGE_NAME, version: "0.1.0" };
}

/**
 * Verify that `@srimanh/agentgate` (and not the unrelated `agentgate` package) is
 * installed locally in `cwd` (either under `node_modules/@srimanh/agentgate` or
 * inside the source monorepo).
 */
export function resolveLocalInstallation(cwd: string): LocalInstallState {
  const pkgPathSegments = PACKAGE_NAME.split("/");
  const consumerPkg = readJsonObject(join(cwd, "node_modules", ...pkgPathSegments, "package.json"));
  const consumerEntry = join(cwd, "node_modules", ...pkgPathSegments, "dist", "cli", "index.js");
  if (consumerPkg?.name === PACKAGE_NAME && existsSync(consumerEntry)) {
    return {
      installed: true,
      hookCommand: DIRECT_HOOK_COMMAND,
      unrelatedAgentgateInstalled: false,
    };
  }

  const monoPkg = readJsonObject(join(cwd, "packages", "agentgate", "package.json"));
  const monoEntry = join(cwd, "packages", "agentgate", "dist", "cli", "index.js");
  if (monoPkg?.name === PACKAGE_NAME && existsSync(monoEntry)) {
    return {
      installed: true,
      hookCommand: MONOREPO_HOOK_COMMAND,
      unrelatedAgentgateInstalled: false,
    };
  }

  const unrelatedPkg = readJsonObject(join(cwd, "node_modules", "agentgate", "package.json"));
  const unrelatedAgentgateInstalled = Boolean(
    unrelatedPkg && typeof unrelatedPkg.name === "string" && unrelatedPkg.name !== PACKAGE_NAME,
  );

  return {
    installed: false,
    hookCommand: DIRECT_HOOK_COMMAND,
    unrelatedAgentgateInstalled,
  };
}

function defaultInstallRunner(cwd: string, packageSpec: string): boolean {
  const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
  try {
    execFileSync(
      npmBin,
      ["install", "--save-dev", "--no-audit", "--no-fund", "--ignore-scripts", packageSpec],
      { cwd, stdio: "pipe" },
    );
    return true;
  } catch {
    return false;
  }
}

function cliBasename(token: string): string {
  const idx = Math.max(token.lastIndexOf("/"), token.lastIndexOf("\\"));
  const base = idx >= 0 ? token.slice(idx + 1) : token;
  return base.replace(/\.(cmd|exe|bat)$/i, "").toLowerCase();
}

function parseInlineCommandSegments(command: string): {
  segments: string[][];
  hasOperators: boolean;
  parseError: boolean;
} {
  let parsed: ReturnType<typeof parseShell>;
  try {
    parsed = parseShell(command);
  } catch {
    return { segments: [], hasOperators: false, parseError: true };
  }

  const segments: string[][] = [];
  let segment: string[] = [];
  let hasOperators = false;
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
    hasOperators = true;
    if (segment.length > 0) {
      segments.push(segment);
      segment = [];
    }
  }
  if (segment.length > 0) segments.push(segment);
  return { segments, hasOperators, parseError: false };
}

const isAgentGatePkgToken = (token: string): boolean => {
  const lower = token.toLowerCase();
  return (
    cliBasename(token) === "agentgate" || lower === PACKAGE_NAME || lower === "agentgate-guard"
  );
};

const DIRECT_CLI_ENTRY_RE =
  /(?:^|[/\\])(?:packages[/\\]agentgate|node_modules[/\\](?:@srimanh[/\\]agentgate|agentgate-guard))[/\\]dist[/\\]cli[/\\]index\.js$/i;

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
    Boolean(tokens[idx] && isAgentGatePkgToken(tokens[idx]!) && tokens[idx + 1] === "hook");

  if (bin === "agentgate" || bin === "agentgate-guard") return tokens[i + 1] === "hook";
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
    return Boolean(script && DIRECT_CLI_ENTRY_RE.test(script) && tokens[i + 2] === "hook");
  }
  return false;
}

/**
 * Identify a standalone legacy `npx agentgate hook` / `npx --no-install agentgate hook`
 * style command that can be safely upgraded in place without breaking custom wrappers.
 */
function isStandaloneLegacyNpxHook(tokens: string[]): boolean {
  if (tokens.length < 3) return false;
  // Do not rewrite commands with inline env prefixes or extra trailing args.
  const bin = cliBasename(tokens[0]!);
  if (bin !== "npx") return false;
  let j = 1;
  while (j < tokens.length && tokens[j]!.startsWith("-")) {
    const flag = tokens[j]!;
    j++;
    if (flag === "--") break;
    if (!RUNNER_FLAG_ALLOWLIST.has(flag)) return false;
  }
  const pkg = tokens[j];
  return Boolean(
    pkg && isAgentGatePkgToken(pkg) && tokens[j + 1] === "hook" && tokens.length === j + 2,
  );
}

type HookMatchKind = "none" | "current" | "legacy" | "ambiguous";

/**
 * Classify an existing Claude PreToolUse command hook without matching unrelated
 * commands (such as `echo "agentgate hook"`) or non-command hooks.
 */
function classifyAgentGateHook(hook: unknown): {
  kind: HookMatchKind;
  hook?: Record<string, unknown>;
} {
  if (!isPlainObject(hook) || hook.type !== "command" || typeof hook.command !== "string") {
    return { kind: "none" };
  }

  // Claude Code exec-form hooks pass `command` as executable + `args` array; preserve shape.
  if (hook.args !== undefined) {
    if (!Array.isArray(hook.args) || !hook.args.every((a) => typeof a === "string")) {
      return { kind: "none" };
    }
    return isAgentGateSegment([hook.command, ...hook.args])
      ? { kind: "ambiguous", hook }
      : { kind: "none" };
  }

  const { segments, hasOperators, parseError } = parseInlineCommandSegments(hook.command);
  if (parseError) return { kind: "none" };
  const matched = segments.filter(isAgentGateSegment);
  if (matched.length === 0) return { kind: "none" };

  if (!hasOperators && segments.length === 1) {
    const tokens = segments[0]!;
    if (
      cliBasename(tokens[0]!) === "node" &&
      tokens.length === 3 &&
      DIRECT_CLI_ENTRY_RE.test(tokens[1]!) &&
      tokens[2] === "hook"
    ) {
      return { kind: "current", hook };
    }
    if (isStandaloneLegacyNpxHook(tokens)) {
      return { kind: "legacy", hook };
    }
  }
  return { kind: "ambiguous", hook };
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

/** CLI-1 / CLI-2 / CLI-8 / REL-1: one command to protect a repo without bare npx hook lookups. */
export function runInit(cwd = process.cwd(), options: InitOptions = {}): void {
  const dir = join(cwd, ".claude");
  const file = join(dir, "settings.json");
  // Validate existing Claude settings and policy approval timeout before writing or installing anything.
  const settings = readExistingSettings(file);

  const yamlPath = join(cwd, "agentgate.yaml");
  const hasYaml = existsSync(yamlPath);
  const approvalTimeoutSeconds = readApprovalTimeoutSeconds(hasYaml ? yamlPath : templatePath());
  const requiredTimeout = computeHookTimeoutSeconds(approvalTimeoutSeconds);

  const ownPkg = readOwnPackageMeta();
  let installState = resolveLocalInstallation(cwd);
  const allowInstall = options.installMissing ?? process.env.AGENTGATE_SKIP_INSTALL !== "1";

  if (!installState.installed && allowInstall && existsSync(join(cwd, "package.json"))) {
    const envSource = process.env.AGENTGATE_INSTALL_SOURCE?.trim();
    const spec = options.packageSource ?? (envSource || `${ownPkg.name}@${ownPkg.version}`);
    const runner = options.installRunner ?? defaultInstallRunner;
    if (runner(cwd, spec)) {
      installState = resolveLocalInstallation(cwd);
      if (installState.installed) {
        console.log(`- installed ${ownPkg.name} locally`);
      }
    }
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
  let migratedLegacyCommand = false;
  let hasAmbiguousHook = false;
  let settingsChanged = false;
  for (const entry of existingPreToolUse) {
    if (!isPlainObject(entry) || !Array.isArray(entry.hooks)) continue;
    for (const hook of entry.hooks) {
      const classified = classifyAgentGateHook(hook);
      if (classified.kind === "none" || !classified.hook) continue;
      foundAgentGateHook = true;
      const matchedHook = classified.hook;

      if (classified.kind === "legacy" && matchedHook.command !== installState.hookCommand) {
        matchedHook.command = installState.hookCommand;
        migratedLegacyCommand = true;
        settingsChanged = true;
      } else if (classified.kind === "ambiguous") {
        hasAmbiguousHook = true;
      }

      if (!isValidHookTimeout(matchedHook.timeout) || matchedHook.timeout < requiredTimeout) {
        matchedHook.timeout = requiredTimeout;
        settingsChanged = true;
      }
    }
  }

  if (!foundAgentGateHook) {
    const hooks = (settings.hooks ??= {}) as Record<string, unknown>;
    const preToolUse = (hooks.PreToolUse ??= []) as unknown[];
    preToolUse.push({
      matcher: "*",
      hooks: [{ type: "command", command: installState.hookCommand, timeout: requiredTimeout }],
    });
    settingsChanged = true;
  }

  if (settingsChanged) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
    if (!foundAgentGateHook) {
      console.log("- added PreToolUse hook to .claude/settings.json");
    } else if (migratedLegacyCommand) {
      console.log("- migrated legacy hook command and settings in .claude/settings.json");
    } else {
      console.log("- updated PreToolUse hook timeout in .claude/settings.json");
    }
  } else {
    console.log("• hook already installed");
  }

  if (hasAmbiguousHook) {
    console.log(
      `• custom/wrapped AgentGate hook preserved in .claude/settings.json; update legacy hook command manually to \`${installState.hookCommand}\``,
    );
  }

  const verified = resolveLocalInstallation(cwd);
  if (verified.installed) {
    if (hasAmbiguousHook) {
      console.log(
        `\nManual action required: finish updating the preserved AgentGate hook in .claude/settings.json to \`${installState.hookCommand}\` before relying on or committing this configuration.`,
      );
      return;
    }
    console.log(
      "\nDone. Commit agentgate.yaml and .claude/settings.json. Every agent in this repo is now guarded.",
    );
    return;
  }

  if (verified.unrelatedAgentgateInstalled) {
    console.log(
      `\nWarning: found unrelated "agentgate" package in node_modules instead of "${ownPkg.name}".`,
    );
  }
  console.log(`\nSetup incomplete: "${ownPkg.name}" is not installed locally in this project.`);
  console.log(
    `Policy protection is NOT active until "${ownPkg.name}" is installed locally (e.g., npm install -D ${ownPkg.name}@${ownPkg.version}).`,
  );
}
