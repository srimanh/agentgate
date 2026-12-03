#!/usr/bin/env node
import { InitError, runInit } from "./init.js";
import { runHook } from "./hook.js";
import { runObserve } from "./observe.js";
import { runExplain } from "./explain.js";
import { decide } from "../engine/index.js";
import { loadPolicy, PolicyError } from "../policy.js";
import type { Tool } from "../types.js";
import { formatPacksList } from "../packs/index.js";

const [cmd, ...args] = process.argv.slice(2);

async function main() {
  switch (cmd) {
    case "init":
      return runInit();
    case "hook":
      return runHook(undefined, undefined, args[0] === "--launcher-v1");
    case "observe":
      return runObserve();
    case "test": {
      // CLI-5: agentgate test [--sql|--shell] "<input>"
      const tool: Tool = args[0] === "--sql" ? "sql" : "shell";
      const input = args.filter((a) => !a.startsWith("--")).join(" ");
      const d = decide({ tool, input, sessionId: "cli", user: "cli" }, loadPolicy());
      console.log(`${d.decision.toUpperCase()}  [${d.rule}]  ${d.reason}`);
      return;
    }
    case "explain":
      return runExplain(args);
    case "packs":
      if (args[0] !== "list") {
        console.error("Usage: agentgate packs list");
        process.exitCode = 1;
        return;
      }
      console.log(formatPacksList());
      return;
    case "proxy":
      console.error("agentgate proxy: not implemented yet (CLI-4)");
      process.exitCode = 1;
      return;
    default:
      console.log("Usage: agentgate <init|hook|observe|test|explain|packs|proxy>");
  }
}
main().catch((e) => {
  // A broken policy or settings file is a user error: show the clean message, not a stack trace.
  console.error(e instanceof PolicyError || e instanceof InitError ? `agentgate: ${e.message}` : e);
  process.exit(1);
});
