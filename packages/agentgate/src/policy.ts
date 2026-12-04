/**
 * Policy loading and validation.
 *
 * `agentgate.yaml` is validated strictly: a typo must raise an error, never
 * silently turn a rule off.
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument, LineCounter, isNode, type Document } from "yaml";
import type { Policy } from "./types.js";
import { getPack, PACK_PRESETS } from "./packs/index.js";

/** Where in the file an error points. 1-based, like editors show it. */
export interface Position {
  file: string;
  line: number;
  col: number;
}

/**
 * A policy problem a human must fix. `path` is the dotted key path
 * (e.g. `rules.sql.block_drop`, empty for the whole file) so callers can
 * point at the exact key; `line`/`col` are set only when loaded from a file.
 */
export class PolicyError extends Error {
  readonly path: string;
  readonly detail: string;
  readonly file?: string;
  readonly line?: number;
  readonly col?: number;

  constructor(path: string, detail: string, pos?: Position) {
    const what = path ? `${path} ${detail}` : detail;
    super(pos ? `${pos.file}:${pos.line}:${pos.col} ${what}` : `agentgate.yaml: ${what}`);
    this.name = "PolicyError";
    this.path = path;
    this.detail = detail;
    this.file = pos?.file;
    this.line = pos?.line;
    this.col = pos?.col;
  }

  /** Same error, now pointing at a place in the file. */
  at(pos: Position): PolicyError {
    return new PolicyError(this.path, this.detail, pos);
  }
}

export function templatePath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "..", "templates", "agentgate.yaml");
}

const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStrArr = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * Describe what we found without echoing large or sensitive values: the message
 * reaches the agent and the dashboard, so scalars are truncated and
 * collections are summarised by type only.
 */
export const found = (v: unknown): string => {
  if (v === undefined) return "missing";
  if (v === null) return "null";
  if (Array.isArray(v)) return `a list of ${v.length}`;
  if (typeof v === "object") return "a mapping";
  if (typeof v === "string")
    return v.length <= 12 ? JSON.stringify(v) : `a string of ${v.length} chars`;
  return String(v);
};

const fail = (path: string, expected: string, value: unknown): PolicyError =>
  new PolicyError(path, `must be ${expected} (got ${found(value)})`);

const SQL_KEYS = [
  "block_drop",
  "block_truncate",
  "block_delete_without_where",
  "block_update_without_where",
] as const;

const MAX_REPEATS = 1000;

function rejectUnknown(raw: unknown, allowed: readonly string[], parent = ""): void {
  if (!raw || typeof raw !== "object") return;
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) {
      throw new PolicyError(parent ? `${parent}.${key}` : key, "is an unknown key");
    }
  }
}

/**
 * Validate shape so a typo can never silently disable a rule (ENG-6).
 * Pure: no positions here, so it also works for policies built in code.
 */
export function validatePolicy(raw: unknown): Policy {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new PolicyError("", "file is empty or not a mapping");
  const p = raw as Policy;
  rejectUnknown(p, ["version", "project", "production_targets", "approval", "rules", "packs"]);
  rejectUnknown(p.approval, ["timeout_seconds"], "approval");
  rejectUnknown(p.rules, ["sql", "shell", "secrets", "budget"], "rules");
  rejectUnknown(p.rules?.sql, SQL_KEYS, "rules.sql");
  rejectUnknown(p.rules?.shell, ["block"], "rules.shell");
  rejectUnknown(p.rules?.secrets, ["sensitive_files", "allowed_domains"], "rules.secrets");
  rejectUnknown(p.rules?.budget, ["max_repeats"], "rules.budget");
  if (p.version !== 1) throw fail("version", "1", p.version);
  if (typeof p.project !== "string") throw fail("project", "a string", p.project);
  if (!isStrArr(p.production_targets))
    throw fail("production_targets", "a list of strings", p.production_targets);
  const timeout = p.approval?.timeout_seconds;
  if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout <= 0)
    throw fail("approval.timeout_seconds", "a positive number", timeout);
  for (const k of SQL_KEYS) {
    const v = p.rules?.sql?.[k];
    if (!isBool(v)) throw fail(`rules.sql.${k}`, "true or false", v);
  }
  const lists = [
    ["rules.shell.block", p.rules.shell?.block],
    ["rules.secrets.sensitive_files", p.rules.secrets?.sensitive_files],
    ["rules.secrets.allowed_domains", p.rules.secrets?.allowed_domains],
  ] as const;
  for (const [path, v] of lists) if (!isStrArr(v)) throw fail(path, "a list of strings", v);
  const max = p.rules.budget?.max_repeats;
  if (!Number.isInteger(max) || max < 1)
    throw fail("rules.budget.max_repeats", "a positive integer", max);
  if (max > MAX_REPEATS) throw fail("rules.budget.max_repeats", `at most ${MAX_REPEATS}`, max);
  validatePacks((p as { packs?: unknown }).packs);
  return p;
}

/** PACK-0: optional `packs` list; an unknown id is an error, never ignored. */
function validatePacks(packs: unknown): void {
  if (packs === undefined) return;
  if (!isStrArr(packs)) throw fail("packs", "a list of pack ids", packs);
  const bad = packs.find((id) => !getPack(id) && !PACK_PRESETS[id]);
  if (bad !== undefined) throw new PolicyError("packs", `has unknown pack ${found(bad)}`);
}

/**
 * Find the source offset for a key path. If the key is missing, fall back to
 * the deepest ancestor that exists, so "missing" errors still point near the fix.
 */
function offsetOf(doc: Document, path: string): number {
  const keys = path ? path.split(".") : [];
  for (let n = keys.length; n >= 0; n--) {
    const node = n === 0 ? doc.contents : doc.getIn(keys.slice(0, n), true);
    if (isNode(node) && node.range) return node.range[0];
  }
  return 0;
}

/** Load agentgate.yaml from cwd, falling back to the default template. */
export function loadPolicy(
  cwd = process.cwd(),
  warn: (message: string) => void = (message) => console.error(message),
): Policy {
  const local = join(cwd, "agentgate.yaml");
  const file = existsSync(local) ? local : templatePath();
  const name = existsSync(local) ? "agentgate.yaml" : "<built-in template>";
  const lineCounter = new LineCounter();
  const doc = parseDocument(readFileSync(file, "utf8"), { lineCounter });
  const pos = (offset: number): Position => ({ file: name, ...lineCounter.linePos(offset) });
  const syntax = doc.errors[0];
  if (syntax) {
    // yaml appends its own "at line X, column Y:"; we already prefix the position.
    const msg = (syntax.message.split("\n")[0] ?? "").replace(/ at line \d+, column \d+:?$/, "");
    throw new PolicyError("", `invalid YAML: ${msg}`, pos(syntax.pos[0]));
  }
  let raw: unknown;
  try {
    // Alias expansion is bounded by yaml; turn its errors into a clean PolicyError.
    raw = doc.toJS({ maxAliasCount: 100 });
  } catch (e) {
    throw new PolicyError("", `invalid YAML: ${(e as Error).message}`, pos(0));
  }
  let policy: Policy;
  try {
    policy = validatePolicy(raw);
  } catch (e) {
    if (e instanceof PolicyError) throw e.at(pos(offsetOf(doc, e.path)));
    throw e;
  }
  if (policy.rules.shell.block.length === 0) {
    const at = pos(offsetOf(doc, "rules.shell.block"));
    warn(
      `${at.file}:${at.line}:${at.col} warning: rules.shell.block is empty; no shell block patterns are configured`,
    );
  }
  return policy;
}
