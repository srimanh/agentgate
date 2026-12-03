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

/** Only SQL client flags contain SQL. A generic `-c` could be shell code or text. */
function* shellSql(input: string, depth = 0): Generator<string> {
  if (depth > 3) return;
  for (const { words } of parseCommands(input)) {
    const inline = inlineScript(words);
    if (inline !== undefined) yield* shellSql(inline, depth + 1);
    const client = words[0];
    if (client !== "psql" && client !== "mysql") continue;
    const short = client === "psql" ? "-c" : "-e";
    const long = client === "psql" ? "--command" : "--execute";
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      if (word === "--") break;
      if (word === short || word === long) {
        if (words[i + 1] !== undefined) yield words[++i];
      } else if (word.startsWith(`${long}=`)) yield word.slice(long.length + 1);
      else if (word.startsWith(short)) yield word.slice(short.length);
    }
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
    for (const sql of shellSql(a.input)) checks.push(checkSql(sql, policy, a.target));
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
