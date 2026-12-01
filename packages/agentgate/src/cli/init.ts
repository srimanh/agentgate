/**
 * `agentgate init`: protect a repository in one command.
 * Idempotent: running it twice changes nothing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { templatePath } from "../policy.js";

/** CLI-1 / CLI-2: one command to protect a repo. */
export function runInit(cwd = process.cwd()): void {
  const yamlPath = join(cwd, "agentgate.yaml");
  if (!existsSync(yamlPath)) {
    copyFileSync(templatePath(), yamlPath);
    console.log("- created agentgate.yaml");
  } else console.log("• agentgate.yaml already exists");

  const dir = join(cwd, ".claude");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "settings.json");
  const settings = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  settings.hooks ??= {};
  settings.hooks.PreToolUse ??= [];
  const already = JSON.stringify(settings.hooks.PreToolUse).includes("agentgate hook");
  if (!already) {
    settings.hooks.PreToolUse.push({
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
