/**
 * Decision engine: the single entry point for every check.
 *
 * Decision order is fixed and documented in docs/engineering/adr/0001:
 *   1. any BLOCK rule wins
 *   2. any ASK rule (e.g. shell.opaque-exec)
 *   3. writes to a production target -> ASK
 *   4. otherwise ALLOW
 * The engine is pure: no IO, no network, no LLM.
 */
import type { Action, Decision, Policy } from "../types.js";
import { ALLOW } from "../types.js";
import { checkSql, isWriteSql } from "./sql.js";
import { checkShell, inlineScript, parseCommands } from "./shell.js";
import { checkSecrets } from "./secrets.js";
import { checkBudget } from "./budget.js";
import { isProductionTarget } from "./targets.js";
import { enabledPacks, evaluatePacks } from "../packs/index.js";

const SQL_CLIENT_FLAGS = new Map([
  ["psql", ["-c", "--command"]],
  ["mysql", ["-e", "--execute"]],
  ["duckdb", ["-c", "-cmd"]],
]);

const opaqueSql: Decision = {
  decision: "ask",
  rule: "sql.unverified",
  reason: "SQL client input is not fully inspectable. Review before allowing it.",
  risk: "medium",
};

const CONTAINER_TOOLS = new Set(["docker", "podman", "kubectl"]);

/** A wrapper hint can trigger stricter review, but cannot establish a trusted destination. */
function wrappedSqlClient(words: string[]): string[] | undefined {
  if (!CONTAINER_TOOLS.has(words[0])) return;
  const exec = words.indexOf("exec", 1);
  if (exec < 0) return;
  for (let i = exec + 2; i < words.length; i++) {
    const client = words[i].split("/").pop() ?? "";
    if (SQL_CLIENT_FLAGS.has(client)) return [client, ...words.slice(i + 1)];
  }
}

/** Only recognized SQL clients use these flags to carry SQL. */
function* shellSql(input: string, depth = 0): Generator<string | null> {
  if (depth > 3) return;
  for (const { words: command, piped, redirected } of parseCommands(input)) {
    const inline = inlineScript(command);
    if (inline !== undefined) yield* shellSql(inline, depth + 1);
    const wrapped = wrappedSqlClient(command);
    const words = wrapped ?? command;
    const flags = SQL_CLIENT_FLAGS.get(words[0]);
    if (!flags) continue;
    const [short, long] = flags;
    const statements: (string | null)[] = [];
    let opaque = piped || redirected || wrapped !== undefined;
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      if (word === "--") break;
      let sql: string | undefined;
      if (words[0] === "duckdb" && word === "-cmd") opaque = true;
      if (word === short || word === long) sql = words[++i] ?? "";
      else if (long && word.startsWith(`${long}=`)) sql = word.slice(long.length + 1);
      else if (words[0] !== "duckdb" && word.startsWith(short)) sql = word.slice(short.length);
      else if (/^(?:-f|--file(?:=|$)|-init(?:=|$)|--init-command(?:=|$))/.test(word))
        opaque = true;
      if (sql !== undefined) statements.push(sql.trim() ? sql : null);
    }
    if (!statements.length || opaque) yield null;
    yield* statements;
  }
}

/**
 * The brain. Deterministic: rules decide, AI only explains (later).
 * Order: any block (from any check) wins, then any ask (e.g. shell.opaque-exec),
 * then production approval, then allow.
 */
export function decide(a: Action, policy: Policy, budgetStore?: Map<string, number>): Decision {
  const checks: (Decision | null)[] = [];
  if (a.tool === "sql") checks.push(checkSql(a.input, policy, a.target));
  if (a.tool === "shell") {
    checks.push(checkShell(a.input, policy));
    checks.push(checkSecrets(a.input, policy));
    for (const sql of shellSql(a.input))
      checks.push(sql === null ? opaqueSql : checkSql(sql, policy, a.target));
  }
  if (a.tool === "http") checks.push(checkSecrets(a.input, policy));
  // PACK-0: enabled packs run after built-in rules, so built-in ids win ties.
  checks.push(evaluatePacks(a, enabledPacks(policy)));
  checks.push(checkBudget(a, policy, budgetStore));

  const hit = checks.find((d) => d && d.decision === "block");
  if (hit) return hit;
  // Rule-specific asks (e.g. sql.drop-index-prod) beat the generic prod approval.
  const asked = checks.find((d) => d && d.decision === "ask");
  if (asked) return asked;

  // ENG-5: production writes need a human.
  if (isProductionTarget(a.target, policy)) {
    const write = a.tool === "sql" ? isWriteSql(a.input) : a.tool !== "file";
    if (write)
      return {
        decision: "ask",
        rule: "prod.approval",
        reason: `Write to production target "${a.target}"`,
        risk: "medium",
      };
  }
  return ALLOW;
}
