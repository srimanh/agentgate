/**
 * Shell rules.
 *
 * Commands are tokenised with shell-quote and split on operators (`&&`, `;`, `|`),
 * so a dangerous command cannot hide behind a harmless one. A leading `sudo`
 * is stripped. Flag patterns like `-rf` also match `-fr` and `-r -f`.
 */
import { parse } from "shell-quote";
import type { Decision, Policy } from "../types.js";

/** A simple command plus whether its stdin comes from a pipe. */
export interface SimpleCommand {
  words: string[];
  piped: boolean;
}

/** Leading wrappers that run the next word as the real command. */
const PREFIXES = new Set(["sudo", "env"]);
const SHELLS = new Set(["bash", "sh", "zsh", "dash"]);
/** Nested `bash -c` deeper than this is treated as opaque (fail safe). */
const MAX_DEPTH = 3;

/** Strip `sudo`, `env`, `VAR=x` and paths like `/bin/sh` so rules see the real command. */
function unwrap(words: string[]): string[] {
  let w = words;
  while (w.length && (PREFIXES.has(w[0]) || /^[A-Za-z_]\w*=/.test(w[0]))) w = w.slice(1);
  if (w.length && w[0].includes("/") && SHELLS.has(w[0].split("/").pop() ?? ""))
    w = [w[0].split("/").pop() as string, ...w.slice(1)];
  return w;
}

/**
 * Split a command line into simple commands (handles && ; | and sudo).
 * Operators are kept as `piped` so we can see when stdin is fed into a shell.
 */
export function parseCommands(cmd: string): SimpleCommand[] {
  const out: SimpleCommand[] = [{ words: [], piped: false }];
  for (const t of parse(cmd)) {
    if (typeof t === "object" && t !== null && "op" in t)
      out.push({ words: [], piped: t.op === "|" });
    else if (typeof t === "string") out[out.length - 1].words.push(t);
  }
  return out.map((c) => ({ ...c, words: unwrap(c.words) })).filter((c) => c.words.length > 0);
}

/** Backwards-compatible word lists. */
export function splitCommands(cmd: string): string[][] {
  return parseCommands(cmd).map((c) => c.words);
}

/** For `bash -lc "<s>"` return `<s>`; undefined if this is not an inline-script shell call. */
function inlineScript(words: string[]): string | undefined {
  if (!SHELLS.has(words[0])) return undefined;
  const flagIdx = words.findIndex((w, i) => i > 0 && /^-[a-z]*c[a-z]*$/i.test(w));
  if (flagIdx < 0) return undefined;
  return words.slice(flagIdx + 1).find((w) => !w.startsWith("-")) ?? "";
}

/** `eval`, or a shell reading its script from a pipe: we cannot see what runs. */
function isOpaque(c: SimpleCommand): boolean {
  if (c.words[0] === "eval") return true;
  if (!c.piped || !SHELLS.has(c.words[0])) return false;
  const args = c.words.slice(1);
  return args.includes("-s") || args.every((w) => w.startsWith("-"));
}

const opaque = (reason: string): Decision => ({
  decision: "ask",
  rule: "shell.opaque-exec",
  reason,
  risk: "medium",
});

function matches(words: string[], pattern: string): boolean {
  const p = pattern.split(/\s+/);
  if (words[0] !== p[0]) return false;
  // Every pattern token must appear; flags like -rf also match -fr / -r -f.
  return p.slice(1).every((tok) => {
    if (/^-[a-z]+$/i.test(tok)) {
      const flags = new Set(
        words.filter((w) => /^-[a-z]+$/i.test(w)).flatMap((w) => w.slice(1).split("")),
      );
      return tok
        .slice(1)
        .split("")
        .every((f) => flags.has(f));
    }
    if (tok === "--force") return words.includes("--force") || words.includes("-f");
    return words.includes(tok);
  });
}

function blockRule(words: string[], policy: Policy): Decision | null {
  const pattern = policy.rules.shell.block.find((p) => matches(words, p));
  if (!pattern) return null;
  return {
    decision: "block",
    rule: `shell.${pattern.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`,
    reason: `"${pattern}" is blocked`,
    risk: "high",
  };
}

/**
 * ENG-3: block dangerous shell commands, recursing into `bash -c "<s>"`.
 * Returns block, ask (opaque execution) or null. Any block found anywhere wins
 * over an ask, so `eval x; rm -rf /` still blocks.
 */
export function checkShell(cmd: string, policy: Policy, depth = 0): Decision | null {
  if (depth > MAX_DEPTH) return opaque(`Shell nesting deeper than ${MAX_DEPTH} levels`);
  let ask: Decision | null = null;
  for (const c of parseCommands(cmd)) {
    const block = blockRule(c.words, policy);
    if (block) return block;
    const inner = inlineScript(c.words);
    const d =
      inner !== undefined
        ? checkShell(inner, policy, depth + 1)
        : isOpaque(c)
          ? opaque(`"${c.words[0]}" runs code we cannot inspect`)
          : null;
    if (d?.decision === "block") return d;
    ask ??= d;
  }
  return ask;
}
