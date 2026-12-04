import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { persistentLoopCounter } from "../../src/cli/loop-state.js";
import { evaluateHook } from "../../src/cli/hook.js";
import { action, policy } from "../helpers.js";

const DAY = 86_400_000;
let cwd: string;
let now: number;
const stateDir = () => join(cwd, ".agentgate");
const stateFile = () => join(stateDir(), "state.json");
const counter = () => persistentLoopCounter(cwd, () => now);

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "agentgate-loop-"));
  now = DAY;
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

describe("persistent loop storage", () => {
  it("expires inactive sessions without disturbing active sessions", () => {
    const a = { ...action("shell", "printf a"), sessionId: "a" };
    const b = { ...a, sessionId: "b" };
    expect(counter()(a)).toBe(1);
    expect(counter()(b)).toBe(1);
    now += DAY - 1;
    expect(counter()(b)).toBe(2);
    now++;
    expect(counter()(b)).toBe(3);
    expect(Object.keys(JSON.parse(readFileSync(stateFile(), "utf8")).sessions)).toHaveLength(1);
    expect(counter()(a)).toBe(1);
  });

  it("does not overwrite a symlinked state file", () => {
    const external = join(cwd, "keep.json");
    writeFileSync(external, "untouched");
    mkdirSync(stateDir());
    symlinkSync(external, stateFile());
    expect(() => counter()(action("shell", "printf ok"))).toThrow();
    expect(readFileSync(external, "utf8")).toBe("untouched");
  });

  it("asks on corrupt state, but never downgrades a hard block", () => {
    mkdirSync(stateDir());
    writeFileSync(stateFile(), "corrupt");
    const evalCommand = (command: string) =>
      evaluateHook(
        JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
        () => policy,
        counter(),
      ).decision;
    expect(evalCommand("printf ok")).toMatchObject({ decision: "ask", rule: "budget.state-error" });
    expect(evalCommand("rm -rf ./synthetic-fixture")).toMatchObject({
      decision: "block",
      rule: "shell.rm-rf",
    });
    expect(readFileSync(stateFile(), "utf8")).toBe("corrupt");
  });
});
