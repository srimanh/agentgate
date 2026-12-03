/**
 * Policy editor model (landing "Rules your team reviews like code").
 * Pure data: the YAML shown on the page, which lines are toggleable, and how
 * toggles map onto a real `Policy`. The preview runs the real engine
 * (lib/policy-preview.ts); test/policy-model.test.ts keeps it honest.
 */
import type { Policy } from "@srimanh/agentgate/src/types";

export type ToggleKey =
  | "block_drop"
  | "block_truncate"
  | "block_delete_without_where"
  | "block_update_without_where"
  | "shell:rm -rf"
  | "shell:git push --force"
  | "shell:git push -f"
  | "shell:terraform destroy"
  | "shell:git reset --hard";

export type Toggles = Record<ToggleKey, boolean>;

export const DEFAULT_TOGGLES: Toggles = {
  block_drop: true,
  block_truncate: true,
  block_delete_without_where: true,
  block_update_without_where: true,
  "shell:rm -rf": true,
  "shell:git push --force": true,
  "shell:git push -f": true,
  "shell:terraform destroy": true,
  "shell:git reset --hard": true,
};

/** Token kinds the editor colours. */
export type Tok = { t: string; k?: "key" | "str" | "num" | "bool" | "com" | "punct" };

/** One editor line. `id` = stable key used by rule-chip highlighting. */
export interface Line {
  id: string;
  indent: number;
  toks: Tok[];
  toggle?: ToggleKey;
}

const SHELL = [
  "rm -rf",
  "git push --force",
  "git push -f",
  "terraform destroy",
  "git reset --hard",
];
const SQL = [
  "block_drop",
  "block_truncate",
  "block_delete_without_where",
  "block_update_without_where",
] as const;

const k = (t: string): Tok => ({ t, k: "key" });
const p = (t: string): Tok => ({ t, k: "punct" });

/** Build the visible YAML for the current toggles. */
export function buildLines(tg: Toggles): Line[] {
  const L: Line[] = [
    {
      id: "c0",
      indent: 0,
      toks: [{ t: "# Edit and commit; changes go through PR review.", k: "com" }],
    },
    { id: "version", indent: 0, toks: [k("version"), p(": "), { t: "1", k: "num" }] },
    { id: "project", indent: 0, toks: [k("project"), p(": "), { t: "acme-api", k: "str" }] },
    { id: "packs", indent: 0, toks: [k("packs"), p(": ["), { t: "core", k: "str" }, p("]")] },
    { id: "production_targets", indent: 0, toks: [k("production_targets"), p(":")] },
    { id: "prod-db", indent: 1, toks: [p("- "), { t: "prod-db", k: "str" }] },
    { id: "approval", indent: 0, toks: [k("approval"), p(":")] },
    { id: "timeout", indent: 1, toks: [k("timeout_seconds"), p(": "), { t: "120", k: "num" }] },
    { id: "rules", indent: 0, toks: [k("rules"), p(":")] },
    { id: "sql", indent: 1, toks: [k("sql"), p(":")] },
    ...SQL.map((key) => ({
      id: key,
      indent: 2,
      toggle: key,
      toks: [k(key), p(": "), { t: String(tg[key]), k: "bool" as const }],
    })),
    { id: "shell", indent: 1, toks: [k("shell"), p(":")] },
    { id: "shell-block", indent: 2, toks: [k("block"), p(":")] },
    ...SHELL.map((cmd) => {
      const key = `shell:${cmd}` as ToggleKey;
      const on = tg[key];
      return {
        id: key,
        indent: 3,
        toggle: key,
        toks: on
          ? [p("- "), { t: `"${cmd}"`, k: "str" as const }]
          : [{ t: `# - "${cmd}"`, k: "com" as const }],
      };
    }),
    { id: "secrets", indent: 1, toks: [k("secrets"), p(":")] },
    {
      id: "sensitive_files",
      indent: 2,
      toks: [k("sensitive_files"), p(": ["), { t: '".env", "id_rsa", …', k: "str" }, p("]")],
    },
    {
      id: "allowed_domains",
      indent: 2,
      toks: [k("allowed_domains"), p(": ["), { t: '"github.com", …', k: "str" }, p("]")],
    },
    { id: "budget", indent: 1, toks: [k("budget"), p(":")] },
    { id: "max_repeats", indent: 2, toks: [k("max_repeats"), p(": "), { t: "20", k: "num" }] },
  ];
  return L;
}

/** Plain text of a line (for caret column + tests). */
export const lineText = (l: Line) => "  ".repeat(l.indent) + l.toks.map((t) => t.t).join("");

/** Rule chip → editor line ids it lives on. Every key is a real rule id (drift-tested). */
export const RULE_LINES: Record<string, string[]> = {
  "sql.no-drop": ["block_drop"],
  "sql.no-drop-column": ["block_drop"],
  "sql.no-truncate": ["block_truncate"],
  "sql.no-delete-without-where": ["block_delete_without_where"],
  "sql.no-update-without-where": ["block_update_without_where"],
  "shell.rm-rf": ["shell:rm -rf"],
  "shell.git-push-force": ["shell:git push --force", "shell:git push -f"],
  "shell.git-reset-hard": ["shell:git reset --hard"],
  "shell.terraform-destroy": ["shell:terraform destroy"],
  "secrets.exfiltration": ["sensitive_files", "allowed_domains"],
  "prod.approval": ["production_targets", "prod-db", "timeout"],
  "budget.loop": ["max_repeats"],
  "pack.core.find-delete": ["packs"],
  "pack.core.find-exec-rm": ["packs"],
  "pack.core.git-push-mirror": ["packs"],
  "pack.core.git-push-delete": ["packs"],
};

/** Apply toggles to a base policy (the engine's DEFAULT_POLICY). Never mutates `base`. */
export function applyToggles(base: Policy, tg: Toggles): Policy {
  const p = structuredClone(base);
  for (const key of SQL) p.rules.sql[key] = tg[key];
  const keep = new Set(SHELL.filter((c) => tg[`shell:${c}` as ToggleKey]));
  const extra = base.rules.shell.block.filter((c) => !SHELL.includes(c));
  p.rules.shell.block = [...SHELL.filter((c) => keep.has(c)), ...extra];
  return p;
}

/** Commands shown in the live verdict preview, with the verdict under the default policy. */
export const PREVIEW = [
  { tool: "sql", input: "DROP TABLE users", rule: "sql.no-drop" },
  { tool: "sql", input: "TRUNCATE users", rule: "sql.no-truncate" },
  { tool: "sql", input: "DELETE FROM users", rule: "sql.no-delete-without-where" },
  { tool: "shell", input: "terraform destroy", rule: "shell.terraform-destroy" },
  { tool: "shell", input: "git reset --hard HEAD~3", rule: "shell.git-reset-hard" },
] as const;

/** Toggle one key and return a new object. */
export const flip = (tg: Toggles, key: ToggleKey): Toggles => ({ ...tg, [key]: !tg[key] });
