/**
 * SQL rules.
 *
 * Statements are parsed into an AST with node-sql-parser so that formatting
 * tricks (case, whitespace, multiple statements) cannot hide a destructive
 * command. If the parser cannot read a statement (it does not support every
 * Postgres feature, e.g. `DROP DATABASE`), we fall back to a conservative
 * keyword check rather than allowing it.
 */
import { createRequire } from "node:module";
import { isProductionTarget } from "./targets.js";
import type { Decision, Policy } from "../types.js";

interface SqlParser {
  astify(sql: string, options: { database: string }): unknown;
}

const require = createRequire(import.meta.url);
let cachedParser: SqlParser | undefined;

/** Lazily load node-sql-parser on first SQL check so non-SQL hook calls skip ~190ms startup cost. */
function getParser(): SqlParser {
  if (!cachedParser) {
    const mod = require("node-sql-parser") as { Parser: new () => SqlParser };
    cachedParser = new mod.Parser();
  }
  return cachedParser;
}

/** Minimal view of a parsed statement. Only the fields we inspect. */
interface Statement {
  type?: string;
  keyword?: string;
  where?: unknown;
  /** ALTER TABLE sub-actions, e.g. `{ action: "drop", resource: "column" }`. */
  expr?: { action?: string; resource?: string }[];
}

/** Minimal view of an expression node in a WHERE clause. */
interface Expr {
  type?: string;
  operator?: string;
  left?: unknown;
  right?: unknown;
  table?: unknown;
  column?: unknown;
}

const block = (rule: string, reason: string): Decision => ({
  decision: "block",
  rule,
  reason,
  risk: "high",
});

const ask = (rule: string, reason: string): Decision => ({
  decision: "ask",
  rule,
  reason,
  risk: "medium",
});

function parse(sql: string): Statement[] | null {
  // Load outside syntax-error catch so a broken parser never silently turns into allow.
  const parser = getParser();
  try {
    const ast = parser.astify(sql, { database: "PostgreSQL" });
    return (Array.isArray(ast) ? ast : [ast]) as unknown as Statement[];
  } catch {
    return null;
  }
}

/** Comparison operators that can tie a column to a value. Anything else fails closed. */
const COMPARISONS = new Set([
  "=",
  "<>",
  "!=",
  "<",
  ">",
  "<=",
  ">=",
  "IN",
  "NOT IN",
  "LIKE",
  "NOT LIKE",
  "ILIKE",
  "NOT ILIKE",
  "BETWEEN",
  "NOT BETWEEN",
  "IS",
  "IS NOT",
]);

/**
 * Stable keys of every column referenced in a node. Does not descend into
 * subqueries: their columns belong to another table and prove nothing here.
 */
function columns(node: unknown, out = new Set<string>()): Set<string> {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    node.forEach((n) => columns(n, out));
    return out;
  }
  const n = node as Expr & Record<string, unknown>;
  if (n.type === "select" || "ast" in n) return out;
  if (n.type === "column_ref") {
    out.add(JSON.stringify([n.table ?? null, n.column]));
    return out;
  }
  Object.values(n).forEach((v) => columns(v, out));
  return out;
}

/** One side references a column that the other side does not: `id = 5`, not `id = id`. */
function comparesColumn(l: unknown, r: unknown): boolean {
  const a = columns(l);
  const b = columns(r);
  return [...a].some((c) => !b.has(c)) || [...b].some((c) => !a.has(c));
}

/**
 * Fail-closed WHERE check (ENG-2). A WHERE counts as a real filter ONLY if it
 * contains a comparison that ties a column to something other than itself.
 * We do not try to recognise tautologies: an attacker needs just one shape a
 * recogniser misses. Instead constants, `id = id`, casts, functions, EXISTS,
 * `NOT (...)` and any unknown node are treated as "no WHERE" and blocked.
 * AND is a filter if any branch is; OR only if every branch is.
 */
export function isRealFilter(where: unknown): boolean {
  if (!where || typeof where !== "object") return false;
  const n = where as Expr;
  if (n.type !== "binary_expr") return false;
  const op = (n.operator ?? "").toUpperCase();
  if (op === "AND") return isRealFilter(n.left) || isRealFilter(n.right);
  if (op === "OR") return isRealFilter(n.left) && isRealFilter(n.right);
  return COMPARISONS.has(op) && comparesColumn(n.left, n.right);
}

/** WHERE that is absent or not a real filter: the statement may hit every row. */
const hitsEveryRow = (s: Statement): boolean => !isRealFilter(s.where);

/** ALTER TABLE with any `DROP [COLUMN] x` sub-action. Drops data irreversibly. */
const dropsColumn = (s: Statement): boolean =>
  s.type === "alter" && (s.expr ?? []).some((e) => e.action === "drop" && e.resource === "column");

/** Replace SQL comments with a space. Crude (ignores quotes) but errs toward matching. */
const stripComments = (sql: string): string =>
  sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");

/** Fallback when the parser fails. Errs on the side of blocking. */
function checkUnparsed(raw: string, r: Policy["rules"]["sql"], safe: boolean): Decision | null {
  // Postgres treats comments as whitespace; strip them so `DROP/**/COLUMN` cannot hide.
  const sql = stripComments(raw);
  if (r.block_drop && /\bdrop\s+(table|database|schema)\b/i.test(sql))
    return block("sql.no-drop", "DROP is not allowed");
  // Any ALTER TABLE ... DROP that is not clearly a constraint counts as a column drop.
  if (r.block_drop && /\balter\s+table\b[^;]*\bdrop\b(?!\s*constraint\b)/i.test(sql))
    return block("sql.no-drop-column", "ALTER TABLE ... DROP COLUMN is not allowed");
  if (r.block_truncate && /\btruncate\b/i.test(sql))
    return block("sql.no-truncate", "TRUNCATE is not allowed");
  if (!safe && /\bdrop\s+index\b/i.test(sql)) return askDropIndex();
  return null;
}

/** DROP INDEX loses no data but can stall queries: ask unless the target is known non-prod. */
const askDropIndex = (): Decision =>
  ask("sql.drop-index-prod", "DROP INDEX on a production or unknown target");

/**
 * Check SQL against `rules.sql`. Returns null when nothing matches.
 * `target` lets target-dependent rules (DROP INDEX on production) return ask;
 * blocks always win over asks across all statements.
 */
export function checkSql(sql: string, policy: Policy, target?: string): Decision | null {
  const r = policy.rules.sql;
  // Only an explicit, non-production target is trusted; a missing target could hide prod.
  const safe = target !== undefined && !isProductionTarget(target, policy);
  const statements = parse(sql);
  if (!statements) return checkUnparsed(sql, r, safe);

  let pending: Decision | null = null;
  for (const s of statements) {
    const type = (s.type ?? "").toLowerCase();
    if (type === "drop" && s.keyword?.toLowerCase() === "index") {
      if (!safe) pending ??= askDropIndex();
      continue;
    }
    if (r.block_drop && dropsColumn(s))
      return block("sql.no-drop-column", "ALTER TABLE ... DROP COLUMN is not allowed");
    if (r.block_drop && type === "drop")
      return block("sql.no-drop", `DROP ${s.keyword ?? ""} is not allowed`.trim());
    if (r.block_truncate && type === "truncate")
      return block("sql.no-truncate", "TRUNCATE is not allowed");
    if (r.block_delete_without_where && type === "delete" && hitsEveryRow(s))
      return block("sql.no-delete-without-where", "DELETE without WHERE would remove every row");
    if (r.block_update_without_where && type === "update" && hitsEveryRow(s))
      return block("sql.no-update-without-where", "UPDATE without WHERE would change every row");
  }
  return pending;
}

/** True if the statement changes data or schema. Used for production approval. */
export function isWriteSql(sql: string): boolean {
  return /\b(insert|update|delete|alter|create|drop|truncate|grant|revoke)\b/i.test(sql);
}
