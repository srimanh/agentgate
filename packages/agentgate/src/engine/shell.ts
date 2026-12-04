/**
 * Shell rules.
 *
 * Commands are tokenised with shell-quote and split on operators (`&&`, `;`, `|`),
 * so a dangerous command cannot hide behind a harmless one. Wrappers such as
 * `sudo -u root`, `env -i`, `timeout 5` and paths like `/bin/rm` are stripped. Flag patterns like `-rf` also match `-fr` and `-r -f`.
 */
import { parse } from "shell-quote";
import type { Decision, Policy } from "../types.js";

/** A simple command plus how its input reaches it. */
export interface SimpleCommand {
  words: string[];
  /** stdin comes from a pipe (`|` or `|&`). */
  piped: boolean;
  /** stdin or args come from `<<<`, `<` or `<(...)`: content we may not see. */
  redirected?: boolean;
  /** Set when a wrapper had flags we do not understand (fail safe -> ask). */
  unknownWrapper?: string;
  /** The executable contains a shell expansion rather than a fixed name. */
  dynamicExecutable?: boolean;
}

/**
 * Wrappers that run a later word as the real command. For each: flags that take
 * a value, flags that do not, and how many positional words to skip (timeout's
 * duration). Unknown flags are treated as opaque instead of guessed.
 */
interface Wrapper {
  argFlags: string[];
  flags: string[];
  positional?: number;
  /** Flags that turn the wrapper into a lookup, e.g. `command -v rm`: stop unwrapping. */
  stop?: string[];
}
const WRAPPERS: Record<string, Wrapper> = {
  sudo: {
    argFlags: ["-u", "-g", "-h", "-p", "-C", "-U", "-r", "-t", "-D", "-R", "-T"],
    flags: ["-E", "-H", "-n", "-S", "-i", "-s", "-b", "-P", "-A", "-k", "-K"],
  },
  env: { argFlags: ["-u", "-C"], flags: ["-i", "-0", "-v", "-"] },
  exec: { argFlags: ["-a"], flags: ["-c", "-l"] },
  command: { argFlags: [], flags: ["-p"], stop: ["-v", "-V"] },
  builtin: { argFlags: [], flags: [] },
  nohup: { argFlags: [], flags: [] },
  nice: { argFlags: ["-n"], flags: [] },
  time: { argFlags: [], flags: ["-p"] },
  timeout: {
    argFlags: ["-s", "-k"],
    flags: ["-v", "--foreground", "--preserve-status"],
    positional: 1,
  },
  busybox: { argFlags: [], flags: [] },
};
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "mksh", "ash", "fish"]);
/** Builtins that run a file in the current shell. */
const SOURCERS = new Set(["source", "."]);
/** Nested `bash -c` deeper than this is treated as opaque (fail safe). */
const MAX_DEPTH = 3;
const EXPANSION = "\u0000";
const COMMAND_PREFIXES = new Set(["{", "if", "then", "elif", "else", "while", "until", "do", "!"]);
const COMMAND_ENDS = new Set(["}", "fi", "done"]);

/** `/usr/bin/BASH` -> `bash`, so paths and case cannot dodge a rule. */
const normalize = (w: string): string => (w.split("/").pop() || w).toLowerCase();

/** Skip a wrapper's own options; returns index of the wrapped command, or -1 if unknown flag. */
function skipWrapperArgs(words: string[], spec: Wrapper): number {
  let i = 1;
  while (i < words.length && words[i].startsWith("-")) {
    const f = words[i];
    if (f === "--") return i + 1;
    if (spec.argFlags.includes(f)) i += 2;
    else if (spec.flags.includes(f) || /^-n?-?\d+$/.test(f)) i += 1;
    else return -1;
  }
  return i + (spec.positional ?? 0);
}

/**
 * Strip wrappers (`sudo -u root`, `env -i X=1`, `timeout 5`, `/usr/bin/env` ...)
 * and normalise word0 so rules see the real command.
 */
function unwrap(c: SimpleCommand): SimpleCommand {
  let w = c.words;
  for (;;) {
    while (w.length && /^[A-Za-z_]\w*=/.test(w[0])) w = w.slice(1);
    if (!w.length) return { ...c, words: w };
    if (w[0].includes(EXPANSION)) return { ...c, words: w, dynamicExecutable: true };
    w = [normalize(w[0]), ...w.slice(1)];
    const spec = Object.hasOwn(WRAPPERS, w[0]) ? WRAPPERS[w[0]] : undefined;
    if (!spec || w.slice(1).some((x) => spec.stop?.includes(x))) return { ...c, words: w };
    const next = skipWrapperArgs(w, spec);
    if (next < 0) return { ...c, words: w, unknownWrapper: w[0] };
    w = w.slice(next);
  }
}

/**
 * Treat unquoted newlines as command separators, like a real shell.
 * shell-quote reads them as whitespace, which would merge `ls\nrm -rf /`
 * into one harmless-looking command. Newlines inside quotes are kept.
 */
export function newlinesToSeparators(cmd: string): string {
  let out = "";
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (ch === "\\" && quote !== "'" && i + 1 < cmd.length) {
      // Backslash-newline is a line continuation, not a separator.
      out += cmd[i + 1] === "\n" ? " " : ch + cmd[i + 1];
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "\n" || ch === "\r") {
      out += " ; ";
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Split a command line into simple commands (handles && ; | |& newlines and wrappers).
 * Pipes and redirects are recorded so we can see when a shell reads hidden input.
 */
export function parseCommands(cmd: string): SimpleCommand[] {
  const out: SimpleCommand[] = [{ words: [], piped: false }];
  for (const t of parse(
    newlinesToSeparators(cmd),
    (name) => `${EXPANSION}${name ? `{${name}}` : ""}`,
  )) {
    const current = out[out.length - 1];
    if (typeof t === "string") {
      if (!current.words.length && (COMMAND_PREFIXES.has(t) || COMMAND_ENDS.has(t))) continue;
      current.words.push(t);
    } else if ("op" in t) {
      if (t.op === "glob") {
        current.words.push(t.pattern);
        continue;
      }
      if (t.op === "<<<" || t.op === "<" || t.op === "<(") {
        current.redirected = true;
        if (t.op !== "<(") continue;
      }
      out.push({ words: [], piped: t.op === "|" || t.op === "|&" });
    }
  }
  return out
    .map(unwrap)
    .filter((c) => c.words.length > 0)
    .map((c) => ({
      ...c,
      words: c.words.map((w) => w.replaceAll(EXPANSION, "$")),
    }));
}

/** Backwards-compatible word lists. */
export function splitCommands(cmd: string): string[][] {
  return parseCommands(cmd).map((c) => c.words);
}

/** For `bash -lc "<s>"` return `<s>`; undefined if this is not an inline-script shell call. */
export function inlineScript(words: string[]): string | undefined {
  if (!SHELLS.has(words[0])) return undefined;
  const flagIdx = words.findIndex((w, i) => i > 0 && /^-[a-z]*c[a-z]*$/i.test(w));
  if (flagIdx < 0) return undefined;
  return words.slice(flagIdx + 1).find((w) => !w.startsWith("-")) ?? "";
}

const XARGS_VALUE_FLAGS = new Set([
  "-a",
  "-d",
  "-E",
  "-I",
  "-L",
  "-n",
  "-P",
  "-s",
  "--arg-file",
  "--delimiter",
  "--eof",
  "--replace",
  "--max-lines",
  "--max-args",
  "--max-procs",
  "--max-chars",
]);

/** Only inspect the program xargs runs, not its option values or the program's arguments. */
function xargsProgram(words: string[]): string | undefined {
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    if (word === "--") return words[i + 1];
    if (word === "-" || !word.startsWith("-")) return word;
    if (XARGS_VALUE_FLAGS.has(word)) i++;
  }
  return undefined;
}

const NODE_VALUE_OPTIONS = new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--experimental-loader",
  "--conditions",
  "-C",
  "--env-file",
  "--env-file-if-exists",
  "--input-type",
]);
const NODE_SWITCHES = new Set([
  "--no-warnings",
  "--trace-warnings",
  "--enable-source-maps",
  "--experimental-strip-types",
  "--no-experimental-strip-types",
  "-i",
  "--interactive",
]);

/** Inline interpreter code is not parsed; known deletion calls require a reviewer. */
function inlineInterpreterReason(words: string[]): string | undefined {
  const [name, ...args] = words;
  const python = /^python(?:\d+(?:\.\d+)*)?$/.test(name);
  if (!python && name !== "node") return undefined;
  const flag = python
    ? /^-[bBdEiIOPqRsSuvx]*c(.*)$/s
    : /^(?:-(?:i?e|i?pe?)|--(?:eval|print)(?:=(.*))?)$/s;
  const unclear = `Could not classify inline ${name} invocation`;
  let sawNodeInline = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--" || arg === "-" || !arg.startsWith("-")) break;
    const match = arg.match(flag);
    if (match) {
      const attachedCode = match[1];
      const code =
        attachedCode === undefined || (python && attachedCode === "") ? args[++i] : attachedCode;
      if (code === undefined) return unclear;
      const deletion = python
        ? /\b(?:remove|unlink|rmdir|removedirs|rmtree)\s*\(/.test(code)
        : /\b(?:rm|unlink|rmdir)(?:Sync)?\s*\(/.test(code);
      if (deletion) return `Inline ${name} code may delete files`;
      if (python) return undefined; // Remaining words are script arguments.
      // Node can process more interpreter options after the first inline operand.
      // A repeat or an optional print operand that looks like an option needs review.
      if (sawNodeInline || (/^(?:-i?p|--print)$/.test(arg) && code.startsWith("-"))) return unclear;
      sawNodeInline = true;
      continue;
    }
    if (python) {
      if (arg === "-W" || arg === "-X") i++;
      else if (arg === "-m") break;
      else if (
        !/^(?:-[bBdEiIOPqRsSuvx]+|-[WX].+)$/.test(arg) &&
        (/^-[^-]*c/.test(arg) || args.slice(i + 1).some((a) => flag.test(a)))
      )
        return unclear;
      continue;
    }
    const option = arg.split("=", 1)[0];
    if (NODE_VALUE_OPTIONS.has(option)) {
      if (arg === option) i++;
    } else if (
      !NODE_SWITCHES.has(arg) &&
      (sawNodeInline || /^-[^-]*[ep]/.test(arg) || args.slice(i + 1).some((a) => flag.test(a)))
    ) {
      // Unknown arity: a following operand may be an option value, not a script.
      return unclear;
    }
  }
  return undefined;
}

/** Why this command runs code we cannot inspect, or undefined if it does not. */
function opaqueReason(c: SimpleCommand): string | undefined {
  const name = c.words[0];
  if (c.dynamicExecutable) return "Executable depends on a shell variable";
  if (name === "xargs" && normalize(xargsProgram(c.words) ?? "") === "rm")
    return '"xargs rm" deletes paths supplied at runtime';
  const interpreter = inlineInterpreterReason(c.words);
  if (interpreter) return interpreter;
  if (c.unknownWrapper) return `"${c.unknownWrapper}" has options we do not understand`;
  if (name === "eval") return `"eval" runs code we cannot inspect`;
  const reader = SHELLS.has(name) || SOURCERS.has(name);
  if (reader && c.redirected) return `"${name}" reads a script from a redirect`;
  if (!c.piped || !SHELLS.has(name)) return undefined;
  const args = c.words.slice(1);
  if (args.includes("-s") || args.every((w) => w.startsWith("-")))
    return `"${name}" runs code we cannot inspect`;
  return undefined;
}

/** `$(...)` or backticks in an inline script: the real command is only known at run time. */
const hasSubstitution = (s: string): boolean => /\$\(|`/.test(s);

const opaque = (reason: string): Decision => ({
  decision: "ask",
  rule: "shell.opaque-exec",
  reason,
  risk: "medium",
});

function matches(words: string[], pattern: string): boolean {
  const p = pattern.split(/\s+/);
  if (words[0] !== p[0]) return false;
  // Option tokens beyond `--` are operands, not flags.
  const separator = words.indexOf("--", 1);
  const options = separator === -1 ? words : words.slice(0, separator);
  return p.slice(1).every((tok) => {
    if (/^-[a-z]+$/i.test(tok)) {
      const flags = new Set(
        options
          .slice(1)
          .filter((w) => /^-[a-z]+$/i.test(w))
          .flatMap((w) => w.slice(1).split("")),
      );
      return tok
        .slice(1)
        .split("")
        .every((f) => flags.has(f));
    }
    if (tok === "--force") return options.includes("--force") || options.includes("-f");
    return (tok.startsWith("-") ? options : words).includes(tok);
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
    const why = opaqueReason(c);
    let d = inner !== undefined ? checkShell(inner, policy, depth + 1) : null;
    if (d?.decision !== "block" && inner !== undefined && hasSubstitution(inner))
      d = opaque(`"${c.words[0]} -c" script uses command substitution`);
    d ??= why ? opaque(why) : null;
    if (d?.decision === "block") return d;
    ask ??= d;
  }
  return ask;
}
