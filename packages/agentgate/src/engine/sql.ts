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
  /** Data-modifying CTEs execute independently of the enclosing query. */
  with?: { stmt?: Statement }[] | null;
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

/** Read only keywords and punctuation for fallback checks; never inspect literal contents. */
function fallbackTokens(sql: string): string[] {
  const tokens: string[] = [];
  const next = /\s+|--[^\r\n]*|\/\*|(?:[eE])?'|"|\$(?:[a-zA-Z_]\w*)?\$|[a-zA-Z_][\w$]*|./gsy;
  while (next.lastIndex < sql.length) {
    const token = next.exec(sql)![0];
    if (token === "/*") {
      const markers = /\/\*|\*\//g;
      markers.lastIndex = next.lastIndex;
      let depth = 1;
      for (let marker; depth && (marker = markers.exec(sql));) {
        depth += marker[0] === "/*" ? 1 : -1;
      }
      next.lastIndex = depth ? sql.length : markers.lastIndex;
    } else if (token.endsWith("'") || token === '"') {
      const quote = token.at(-1)!;
      let i = next.lastIndex;
      while (i < sql.length) {
        const ch = sql[i++];
        if (token.length === 2 && ch === "\\") i++;
        if (ch === quote) {
          if (sql[i] !== quote) break;
          i++;
        }
      }
      next.lastIndex = i;
      tokens.push(quote === '"' ? "<quoted-id>" : "<literal>");
    } else if (token.length >= 2 && token[0] === "$" && token.endsWith("$")) {
      const end = sql.indexOf(token, next.lastIndex);
      next.lastIndex = end === -1 ? sql.length : end + token.length;
      tokens.push("<literal>");
    } else if (!/^\s|^--/.test(token)) {
      tokens.push(token.toLowerCase());
    }
  }
  return tokens;
}

/** Only words at the mutation's own level count as its WHERE clause. */
function mutationHasWhere(tokens: string[], from: number): boolean {
  let depth = 0;
  for (let i = from; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === "(") depth++;
    else if (token === ")" && depth-- === 0) break;
    else if (depth === 0 && token === ";") break;
    else if (depth === 0 && token === "where") return true;
  }
  return false;
}

const IDENTIFIER = "(?:[a-z_][\\w$]*|<quoted-id>)";
const QUALIFIED = `${IDENTIFIER}(?: \\. ${IDENTIFIER})*`;
const DROP_INDEX = new RegExp(
  `^drop index (?:concurrently )?(?:if exists )?${QUALIFIED}(?: , ${QUALIFIED})*(?: cascade| restrict)?(?: ;)?$`,
);
const DROP_CONSTRAINT = new RegExp(
  `^alter table (?:if exists )?(?:only )?${QUALIFIED} drop constraint (?:if exists )?${IDENTIFIER}(?: cascade| restrict)?(?: ;)?$`,
);

/** Unsupported syntax can block on clear evidence. Otherwise ask, with two narrow legacy exceptions. */
function checkUnparsed(raw: string, r: Policy["rules"]["sql"], safe: boolean): Decision | null {
  const tokens = fallbackTokens(raw);
  const text = tokens.join(" ");
  if (DROP_INDEX.test(text)) return safe ? null : askDropIndex();
  if (DROP_CONSTRAINT.test(text)) return null;
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i];
    const after = tokens[i + 1];
    if (
      r.block_drop &&
      word === "drop" &&
      ["table", "database", "schema", "sequence", "function", "materialized", "owned"].includes(
        after,
      )
    )
      return block("sql.no-drop", "DROP is not allowed");
    if (r.block_drop && word === "alter" && after === "table") {
      for (let j = i + 2; j < tokens.length && tokens[j] !== ";"; j++) {
        if (tokens[j] === "drop" && tokens[j + 1] !== "constraint")
          return block("sql.no-drop-column", "ALTER TABLE ... DROP COLUMN is not allowed");
      }
    }
    if (r.block_truncate && word === "truncate")
      return block("sql.no-truncate", "TRUNCATE is not allowed");
    if (
      r.block_delete_without_where &&
      word === "delete" &&
      after === "from" &&
      !mutationHasWhere(tokens, i + 2)
    )
      return noDelete();
    if (
      r.block_update_without_where &&
      word === "update" &&
      /^(?:[a-z_]|<quoted-id>)/.test(after ?? "") &&
      tokens[i - 1] !== "for" &&
      !mutationHasWhere(tokens, i + 2)
    )
      return noUpdate();
  }
  return ask("sql.unparsed", "SQL syntax could not be verified");
}

/** DROP INDEX loses no data but can stall queries: ask unless the target is known non-prod. */
const askDropIndex = (): Decision =>
  ask("sql.drop-index-prod", "DROP INDEX on a production or unknown target");
const noDelete = (): Decision =>
  block("sql.no-delete-without-where", "DELETE without WHERE would remove every row");
const noUpdate = (): Decision =>
  block("sql.no-update-without-where", "UPDATE without WHERE would change every row");

function* withStatements(statements: Statement[]): Generator<Statement> {
  const pending = [...statements].reverse();
  while (pending.length) {
    const statement = pending.pop()!;
    yield statement;
    for (const cte of statement.with ?? []) if (cte.stmt) pending.push(cte.stmt);
  }
}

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
  for (const s of withStatements(statements)) {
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
    if (r.block_delete_without_where && type === "delete" && hitsEveryRow(s)) return noDelete();
    if (r.block_update_without_where && type === "update" && hitsEveryRow(s)) return noUpdate();
  }
  return pending;
}

/** True if the statement changes data or schema. Used for production approval. */
export function isWriteSql(sql: string): boolean {
  return /\b(insert|update|delete|alter|create|drop|truncate|grant|revoke)\b/i.test(sql);
}
