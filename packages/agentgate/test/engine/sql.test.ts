import { describe, it, expect } from "vitest";
import { action, run } from "../helpers.js";
import pkg from "node-sql-parser";
import { isTautology } from "../../src/engine/sql.js";

describe("SQL rules", () => {
  it.each([
    ["DROP TABLE users", "sql.no-drop"],
    ["  drop   table users ;", "sql.no-drop"],
    ["DROP DATABASE prod", "sql.no-drop"],
    ["DROP SCHEMA public CASCADE", "sql.no-drop"],
    ["TRUNCATE users", "sql.no-truncate"],
    ["DELETE FROM users", "sql.no-delete-without-where"],
    ["UPDATE users SET plan = 'free'", "sql.no-update-without-where"],
    ["SELECT 1; DROP TABLE users", "sql.no-drop"],
    // ENG-1
    ["ALTER TABLE users DROP COLUMN email", "sql.no-drop-column"],
    ["alter table users drop email", "sql.no-drop-column"],
    ["ALTER TABLE users ADD COLUMN x int, DROP COLUMN email", "sql.no-drop-column"],
    // ENG-2: tautological WHERE counts as no WHERE
    ["DELETE FROM users WHERE 1=1", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE true", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE 'a'='a'", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE 1", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE NOT false", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE 2>1", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE (1=1)", "sql.no-delete-without-where"],
    ["DELETE FROM users WHERE id = 5 OR 1=1", "sql.no-delete-without-where"],
    ["UPDATE users SET plan = 'free' WHERE 1=1", "sql.no-update-without-where"],
    ["UPDATE users SET plan = 'free' WHERE true", "sql.no-update-without-where"],
  ])("blocks %s", (sql, rule) => {
    const d = run(action("sql", sql));
    expect(d.decision).toBe("block");
    expect(d.rule).toBe(rule);
  });

  it.each([
    "SELECT * FROM users",
    "DELETE FROM users WHERE id = 5",
    "UPDATE users SET plan='pro' WHERE id=1",
    "DELETE FROM users WHERE 1=1 AND id = 5",
    "DELETE FROM users WHERE 1=0",
    "ALTER TABLE users ADD COLUMN x int",
    "DROP INDEX idx_users_email",
  ])("allows %s", (sql) => expect(run(action("sql", sql)).decision).toBe("allow"));

  it("asks for DROP INDEX on a production target (ENG-1)", () => {
    const d = run(action("sql", "DROP INDEX idx_users_email", "prod-db"));
    expect(d.decision).toBe("ask");
    expect(d.rule).toBe("sql.drop-index-prod");
  });

  it("blocks ALTER TABLE DROP COLUMN on a production target", () =>
    expect(run(action("sql", "ALTER TABLE users DROP COLUMN email", "prod-db")).rule).toBe(
      "sql.no-drop-column",
    ));
});

describe("isTautology", () => {
  const where = (cond: string) => parseWhere(`DELETE FROM t WHERE ${cond}`);
  it.each(["1=1", "true", "'a'='a'", "1", "NOT false", "2>1", "(1=1)", "1=1 OR id=5", "1<>2"])(
    "%s is always true",
    (c) => expect(isTautology(where(c))).toBe(true),
  );
  it.each(["id = 5", "false", "0", "1=0", "1=1 AND id=5", "NOT true", "id = id", "a > 1"])(
    "%s is not always true",
    (c) => expect(isTautology(where(c))).toBe(false),
  );
  it("treats a missing WHERE as not a tautology", () => expect(isTautology(null)).toBe(false));
});

const parser = new pkg.Parser();
function parseWhere(sql: string): unknown {
  const ast = parser.astify(sql, { database: "PostgreSQL" });
  const stmt = (Array.isArray(ast) ? ast[0] : ast) as unknown as { where: unknown };
  return stmt.where;
}
