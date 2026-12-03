import { describe, it, expect } from "vitest";
import { evaluateHook, toAction, toHookOutput } from "../../src/cli/hook.js";
import { policy } from "../helpers.js";

const bash = (command: string) =>
  JSON.stringify({ session_id: "s", tool_name: "Bash", tool_input: { command } });

describe("Claude Code hook", () => {
  it("maps Bash to a shell action", () =>
    expect(toAction({ tool_name: "Bash", tool_input: { command: "ls" } })?.tool).toBe("shell"));
  it("ignores tools it does not guard", () => expect(toAction({ tool_name: "Read" })).toBeNull());
  it("maps block to deny", () =>
    expect(
      toHookOutput({ decision: "block", rule: "r", reason: "x", risk: "high" }).hookSpecificOutput
        .permissionDecision,
    ).toBe("deny"));
  it("denies rm -rf end to end", () =>
    expect(evaluateHook(bash("rm -rf /")).decision?.decision).toBe("block"));
});

describe("Hook fails safe", () => {
  it("bad JSON asks a human", () =>
    expect(evaluateHook("{not json").decision?.decision).toBe("ask"));
  it("broken policy asks a human", () => {
    const r = evaluateHook(bash("ls"), () => {
      throw new Error("boom");
    });
    expect(r.decision?.rule).toBe("agentgate.error");
  });
  it("unguarded tool returns no decision", () =>
    expect(evaluateHook(JSON.stringify({ tool_name: "Read" })).decision).toBeNull());
});

describe("Production targets from MCP server names (ENG-5)", () => {
  const prodPolicy = (targets: string[]) => () => ({ ...policy, production_targets: targets });
  const mcp = (tool_name: string, tool_input: Record<string, unknown> = {}) =>
    JSON.stringify({ session_id: "s", tool_name, tool_input });
  const decideMcp = (name: string, input: Record<string, unknown>, targets = ["main-db"]) =>
    evaluateHook(mcp(name, input), prodPolicy(targets)).decision;

  it("sets target to the MCP server name", () =>
    expect(toAction({ tool_name: "mcp__main-db__query", tool_input: { sql: "x" } })?.target).toBe(
      "main-db",
    ));
  it("ALTER on a production server asks", () =>
    expect(decideMcp("mcp__main-db__query", { sql: "ALTER TABLE t ADD c int" })?.decision).toBe(
      "ask",
    ));
  it("SELECT on a production server is allowed", () =>
    expect(decideMcp("mcp__main-db__query", { sql: "SELECT 1" })?.decision).toBe("allow"));
  it("DROP on a production server is blocked", () =>
    expect(decideMcp("mcp__main-db__query", { sql: "DROP TABLE users" })?.decision).toBe("block"));
  it("ALTER on a non-production server is allowed", () =>
    expect(decideMcp("mcp__staging-db__query", { sql: "ALTER TABLE t ADD c int" })?.decision).toBe(
      "allow",
    ));
  it("a server merely named prod is not production unless listed", () =>
    expect(decideMcp("mcp__prod-db__query", { sql: "ALTER TABLE t ADD c int" })?.decision).toBe(
      "allow",
    ));
  it("unknown tool on a production server asks", () => {
    const d = decideMcp("mcp__prod-api__unknown_tool", {}, ["prod-api"]);
    expect(d?.decision).toBe("ask");
    expect(d?.rule).toBe("prod.unknown-tool");
  });
  it("unknown tool on a db-named production server asks as unreadable SQL", () =>
    expect(decideMcp("mcp__prod-db__unknown_tool", {}, ["prod-db"])?.rule).toBe(
      "prod.unreadable-input",
    ));
  it("unknown tool on a non-production server returns no decision", () =>
    expect(decideMcp("mcp__docs__search", {})).toBeNull());
  it("matches server names case-insensitively", () =>
    expect(decideMcp("mcp__MAIN-DB__Query", { query: "UPDATE t SET a=1 WHERE id=1" })?.rule).toBe(
      "prod.approval",
    ));
  it("matches policy targets case-insensitively", () =>
    expect(
      decideMcp("mcp__main-db__query", { sql: "INSERT INTO t VALUES (1)" }, ["Main-DB"])?.decision,
    ).toBe("ask"));
  it("handles underscores in server and tool names", () =>
    expect(
      decideMcp("mcp__main_db__execute_sql", { statement: "DELETE FROM t WHERE id=1" }, ["main_db"])
        ?.decision,
    ).toBe("ask"));
  it("reads statement as SQL", () =>
    expect(toAction({ tool_name: "mcp__x__execute", tool_input: { statement: "S" } })?.input).toBe(
      "S",
    ));
  it("Bash psql with a production host gets that target", () =>
    expect(
      evaluateHook(bash('psql -h main-db -c "ALTER TABLE t ADD c int"'), prodPolicy(["main-db"]))
        .action?.target,
    ).toBe("main-db"));
  it("Bash mysql URL to production asks for writes", () =>
    expect(
      evaluateHook(
        bash("mysql mysql://u@main-db.internal:3306/app -e 'x'"),
        prodPolicy(["main-db"]),
      ).decision?.decision,
    ).toBe("ask"));
  it("Bash without a db client has no target", () =>
    expect(
      evaluateHook(bash("echo main-db"), prodPolicy(["main-db"])).action?.target,
    ).toBeUndefined());
  it("non-MCP tools are unaffected", () => {
    expect(
      toAction({ tool_name: "Write", tool_input: { file_path: "a" } })?.target,
    ).toBeUndefined();
    expect(evaluateHook(bash("ls"), prodPolicy(["main-db"])).decision?.decision).toBe("allow");
  });

  // Review fixes (PR #60).
  const W = "ALTER TABLE users ADD COLUMN x int";
  it.each([
    ["mcp__supabase__apply_migration", { query: "DROP TABLE users" }],
    ["mcp__postgres__run", { sql: "DROP TABLE users" }],
    ["mcp__docs__anything", { statement: "DROP TABLE users" }],
    ["mcp__x__migrate", { command: "DROP TABLE users" }],
  ])("classifies %s as SQL and blocks DROP", (name, input) =>
    expect(decideMcp(name, input)?.decision).toBe("block"),
  );
  it.each([
    [{ sql: "SELECT 1", statement: W }],
    [{ sql: "SELECT 1", query: W }],
    [{ command: W }],
    [{ q: W }],
    [{ body: W }],
    [{ statements: [W] }],
    [{ sql: [W] }],
    [{ params: { sql: W } }],
  ])("checks every SQL-ish value on production: %j asks", (input) =>
    expect(decideMcp("mcp__main-db__query", input)?.decision).toBe("ask"),
  );
  it("block beats ask across values", () =>
    expect(decideMcp("mcp__main-db__query", { sql: W, query: "DROP TABLE users" })?.decision).toBe(
      "block",
    ));
  it.each([[{}], [{ sql: "" }], [{ foo: 1 }]])(
    "unreadable SQL input on production asks: %j",
    (input) => expect(decideMcp("mcp__main-db__query", input)?.rule).toBe("prod.unreadable-input"),
  );
  it("counts unreadable production SQL once and enforces its loop budget", () => {
    const raw = mcp("mcp__main-db__query", {});
    let count = 0;
    const local = structuredClone(prodPolicy(["main-db"])());
    local.rules.budget.max_repeats = 1;
    const counter = () => ++count;
    expect(evaluateHook(raw, () => local, counter).decision?.rule).toBe("prod.unreadable-input");
    expect(evaluateHook(raw, () => local, counter).decision?.rule).toBe("budget.loop");
    expect(
      evaluateHook(
        raw,
        () => local,
        () => {
          throw new Error("state unavailable");
        },
      ).decision?.rule,
    ).toBe("budget.state-error");
    expect(count).toBe(2);
  });
  it("unreadable SQL input off production allows", () =>
    expect(decideMcp("mcp__staging-db__query", {})?.decision).toBe("allow"));
  it("server names with __ match the configured target", () => {
    const r = evaluateHook(
      mcp("mcp__main__db__query", { sql: W }),
      prodPolicy(["main", "main__db"]),
    );
    expect(r.decision?.decision).toBe("ask");
    expect(r.action?.target).toBe("main__db");
  });
  it("uppercase MCP prefix still classified", () =>
    expect(decideMcp("MCP__Main-DB__query", { sql: W })?.decision).toBe("ask"));
  it.each([
    `psql -h 'prod-db' -c "${W}"`,
    `psql -h "prod-db" -c "${W}"`,
    `psql "host=prod-db dbname=x" -c "${W}"`,
    `PGHOST=prod-db psql -c "${W}"`,
    `pg_dump --host=prod-db app`,
  ])("shell to production asks: %s", (cmd) =>
    expect(evaluateHook(bash(cmd), prodPolicy(["prod-db"])).decision?.decision).toBe("ask"),
  );
  it("shell to staging stays allowed", () =>
    expect(
      evaluateHook(bash(`psql -h staging-db -c "${W}"`), prodPolicy(["prod-db"])).decision
        ?.decision,
    ).toBe("allow"));
  it("target name as part of another word does not match", () =>
    expect(
      evaluateHook(bash(`psql -h prod-db2 -c "${W}"`), prodPolicy(["prod-db"])).action?.target,
    ).toBeUndefined());
});

describe("Hook fails safe on a throwing pack matcher", () => {
  it("returns ask, never allow", async () => {
    const { corePack } = await import("../../src/packs/core.js");
    const boom = {
      ...corePack.rules[0],
      id: "boom",
      match: () => {
        throw new Error("matcher bug");
      },
    };
    corePack.rules.push(boom);
    try {
      const d = evaluateHook(bash("ls"), () => policy).decision;
      expect(d?.decision).toBe("ask");
      expect(d?.rule).toBe("agentgate.error");
    } finally {
      corePack.rules.pop();
    }
  });
});
