/**
 * CLI-9: `agentgate explain` prints the verdict, matched pack/rule, why, and a safer
 * alternative. Exit code mirrors the verdict so scripts can branch on it:
 * 0 allow, 2 ask, 1 block (and 1 for usage or policy errors).
 */
import { explainAction, type Explanation } from "../engine/explain.js";
import { loadPolicy } from "../policy.js";
import type { DecisionKind, Tool } from "../types.js";

export interface ExplainArgs {
  tool: Tool;
  target?: string;
  json: boolean;
  input: string;
}

const TOOL_FLAGS: Record<string, Tool> = { "--sql": "sql", "--shell": "shell", "--http": "http" };

export function parseExplainArgs(argv: string[]): ExplainArgs {
  let tool: Tool = "shell";
  let target: string | undefined;
  let json = false;
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a in TOOL_FLAGS) tool = TOOL_FLAGS[a] as Tool;
    else if (a === "--json") json = true;
    else if (a === "--target") target = argv[++i];
    else rest.push(a);
  }
  return { tool, ...(target !== undefined ? { target } : {}), json, input: rest.join(" ") };
}

const COLORS: Record<DecisionKind, string> = { allow: "32", ask: "33", block: "31" };
export const EXIT_CODES: Record<DecisionKind, number> = { allow: 0, ask: 2, block: 1 };

/** Displayed rule id: pack rules are namespaced as pack.<pack>.<rule>. */
function displayRule(e: Explanation): string {
  return e.pack ? `pack.${e.pack}.${e.rule}` : e.rule;
}

export function formatExplanation(
  e: Explanation,
  opts: { color: boolean; panel: boolean },
): string {
  const kind = e.decision.decision;
  const verdict = kind.toUpperCase();
  const lines = [
    `rule: ${displayRule(e)}`,
    ...(e.pack ? [`pack: ${e.pack}`] : []),
    `why: ${e.reason}`,
    ...(e.saferAlternative ? [`safer: ${e.saferAlternative}`] : []),
    `risk: ${e.decision.risk}`,
  ];
  const paint = (s: string) => (opts.color ? `\x1b[${COLORS[kind]}m${s}\x1b[0m` : s);
  if (!opts.panel) return [paint(verdict), ...lines].join("\n");
  // Pad by visible width; the ANSI codes are added after padding.
  const width = Math.max(verdict.length, ...lines.map((l) => l.length));
  const row = (text: string, styled = text) => `│ ${styled}${" ".repeat(width - text.length)} │`;
  const bar = "─".repeat(width + 2);
  return [
    `╭${bar}╮`,
    row(verdict, paint(verdict)),
    `├${bar}┤`,
    ...lines.map((l) => row(l)),
    `╰${bar}╯`,
  ].join("\n");
}

export function runExplain(argv: string[]): void {
  const args = parseExplainArgs(argv);
  if (!args.input) {
    console.error(
      'Usage: agentgate explain [--sql|--shell|--http] [--target <name>] [--json] "<input>"',
    );
    process.exitCode = 1;
    return;
  }
  const e = explainAction(
    {
      tool: args.tool,
      input: args.input,
      ...(args.target ? { target: args.target } : {}),
      sessionId: "cli",
      user: "cli",
    },
    loadPolicy(),
    new Map(),
  );
  const tty = process.stdout.isTTY === true;
  const color = tty && !process.env.NO_COLOR;
  console.log(args.json ? JSON.stringify(e, null, 2) : formatExplanation(e, { color, panel: tty }));
  process.exitCode = EXIT_CODES[e.decision.decision];
}
