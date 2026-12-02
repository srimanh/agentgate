/**
 * `agentgate init`: protect a repository in one command.
 * Idempotent: running it twice changes nothing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { templatePath } from "../policy.js";

/** User-facing initialization error (printed cleanly without a stack trace). */
export class InitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InitError";
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

function hasAgentGateHook(entries: unknown[]): boolean {
  return entries.some((entry) => {
    if (!isPlainObject(entry) || !Array.isArray(entry.hooks)) return false;
    return entry.hooks.some(
      (h) =>
        isPlainObject(h) && typeof h.command === "string" && /\bagentgate\s+hook\b/.test(h.command),
    );
  });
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

/** CLI-1 / CLI-2: one command to protect a repo. */
export function runInit(cwd = process.cwd()): void {
  const dir = join(cwd, ".claude");
  const file = join(dir, "settings.json");
  // Validate existing Claude settings first so invalid config never writes partial files.
  const settings = readExistingSettings(file);

  const yamlPath = join(cwd, "agentgate.yaml");
  if (!existsSync(yamlPath)) {
    copyFileSync(templatePath(), yamlPath);
    console.log("- created agentgate.yaml");
  } else console.log("• agentgate.yaml already exists");

  mkdirSync(dir, { recursive: true });
  const hooks = (settings.hooks ??= {}) as Record<string, unknown>;
  const preToolUse = (hooks.PreToolUse ??= []) as unknown[];
  if (!hasAgentGateHook(preToolUse)) {
    preToolUse.push({
      matcher: "*",
      hooks: [{ type: "command", command: "npx agentgate hook" }],
    });
    writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
    console.log("- added PreToolUse hook to .claude/settings.json");
  } else console.log("• hook already installed");
  console.log(
    "\nDone. Commit agentgate.yaml and .claude/settings.json. Every agent in this repo is now guarded.",
  );
}
