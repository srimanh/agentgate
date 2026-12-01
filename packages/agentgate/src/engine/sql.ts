/**
 * SQL rules.
 *
 * Statements are parsed into an AST with node-sql-parser so that formatting
 * tricks (case, whitespace, multiple statements) cannot hide a destructive
 * command. If the parser cannot read a statement (it does not support every
 * Postgres feature, e.g. `DROP DATABASE`), we fall back to a conservative
 * keyword check rather than allowing it.
 */
import pkg from "node-sql-parser";
import type { Decision, Policy } from "../types.js";

const { Parser } = pkg;
const parser = new Parser();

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
  value?: unknown;
  operator?: string;
  left?: unknown;
  right?: unknown;
  expr?: unknown;
}

type Literal = string | number | boolean;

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
  try {
    const ast = parser.astify(sql, { database: "PostgreSQL" });
    return (Array.isArray(ast) ? ast : [ast]) as unknown as Statement[];
  } catch {
    return null;
  }
}

/**
 * Evaluate a constant expression node. Returns undefined for anything that
 * depends on row data (columns, functions, ...), so only pure literals decide.
 */
function evalConst(node: unknown): Literal | undefined {
  const n = (node ?? {}) as Expr;
  switch (n.type) {
    case "number":
    case "bool":
    case "single_quote_string":
    case "string":
      return n.value as Literal;
    case "unary_expr":
      if (n.operator?.toUpperCase() !== "NOT") return undefined;
      return truthy(evalConst(n.expr)) === undefined ? undefined : !truthy(evalConst(n.expr));
    case "binary_expr":
      return evalBinary(n.operator?.toUpperCase() ?? "", n.left, n.right);
    default:
      return undefined;
  }
}

function truthy(v: Literal | undefined): boolean | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string") return undefined; // Postgres rejects WHERE 'a'; stay neutral.
  return Boolean(v);
}

function evalBinary(op: string, l: unknown, r: unknown): Literal | undefined {
  if (op === "OR" || op === "AND") {
    const a = truthy(evalConst(l));
    const b = truthy(evalConst(r));
    // `x OR true` is true whatever x is; `AND` needs both sides known and true.
    if (op === "OR") return a === true || b === true ? true : undefined;
    return a === true && b === true ? true : undefined;
  }
  const a = evalConst(l);
  const b = evalConst(r);
  if (a === undefined || b === undefined || typeof a !== typeof b) return undefined;
  switch (op) {
    case "=":
      return a === b;
    case "<>":
    case "!=":
      return a !== b;
    case ">":
      return a > b;
    case "<":
      return a < b;
    case ">=":
      return a >= b;
    case "<=":
      return a <= b;
    default:
      return undefined;
  }
}

/**
 * True when a WHERE clause matches every row regardless of data
 * (`1=1`, `true`, `'a'='a'`, `NOT false`, `x OR 1=1`). Such a WHERE is no
 * filter at all, so DELETE/UPDATE rules treat it as missing (ENG-2).
 */
export function isTautology(where: unknown): boolean {
  if (!where) return false;
  return truthy(evalConst(where)) === true;
}

/** WHERE that is absent or always true: the statement hits every row. */
const hitsEveryRow = (s: Statement): boolean => !s.where || isTautology(s.where);

/** ALTER TABLE with any `DROP [COLUMN] x` sub-action. Drops data irreversibly. */
const dropsColumn = (s: Statement): boolean =>
  s.type === "alter" && (s.expr ?? []).some((e) => e.action === "drop" && e.resource === "column");

/** Fallback when the parser fails. Errs on the side of blocking. */
function checkUnparsed(sql: string, r: Policy["rules"]["sql"]): Decision | null {
  if (r.block_drop && /\bdrop\s+(table|database|schema)\b/i.test(sql))
    return block("sql.no-drop", "DROP is not allowed");
  // Any ALTER TABLE ... DROP that is not clearly a constraint counts as a column drop.
  if (r.block_drop && /\balter\s+table\b[^;]*\bdrop\s+(?!constraint\b)/i.test(sql))
    return block("sql.no-drop-column", "ALTER TABLE ... DROP COLUMN is not allowed");
  if (r.block_truncate && /\btruncate\b/i.test(sql))
    return block("sql.no-truncate", "TRUNCATE is not allowed");
  return null;
}

/**
 * Check SQL against `rules.sql`. Returns null when nothing matches.
 * `target` lets target-dependent rules (DROP INDEX on production) return ask;
 * blocks always win over asks across all statements.
 */
export function checkSql(sql: string, policy: Policy, target?: string): Decision | null {
  const r = policy.rules.sql;
  const statements = parse(sql);
  if (!statements) return checkUnparsed(sql, r);

  const prod = target !== undefined && policy.production_targets.includes(target);
  let pending: Decision | null = null;
  for (const s of statements) {
    const type = (s.type ?? "").toLowerCase();
    // Dropping an index loses no data but can stall production queries: ask there only.
    if (type === "drop" && s.keyword?.toLowerCase() === "index") {
      if (prod)
        pending ??= ask("sql.drop-index-prod", `DROP INDEX on production target "${target}"`);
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
