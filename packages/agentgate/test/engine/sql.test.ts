import { describe, it, expect } from "vitest";
import { action, run } from "../helpers.js";
import pkg from "node-sql-parser";
import { isRealFilter } from "../../src/engine/sql.js";

const parser = new pkg.Parser();
function parseWhere(sql: string): unknown {
  const ast = parser.astify(sql, { database: "PostgreSQL" });
  const stmt = (Array.isArray(ast) ? ast[0] : ast) as unknown as { where: unknown };
  return stmt.where;
}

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
    // Review repros on PR #50: fail closed on any WHERE without a real column filter.
    ...[
      "NOT (1=0)",
      "id=5 OR NOT (1=0)",
      "id=id",
      "1+1=2",
      "1 IN (1)",
      "1 BETWEEN 0 AND 2",
      "'a' LIKE 'a'",
      "NULL IS NULL",
      "1::bool",
      "CAST(1 AS bool)",
      "E'a'=E'a'",
      "$$a$$=$$a$$",
      "coalesce(null,true)",
      "EXISTS (SELECT 1)",
    ].map((c) => [`DELETE FROM users WHERE ${c}`, "sql.no-delete-without-where"]),
    ["UPDATE users SET a=1 WHERE id=id", "sql.no-update-without-where"],
    // Security review: comments between keywords must not hide an unparsed DROP COLUMN.
    ["ALTER TABLE u DROP/**/COLUMN x CASCADE", "sql.no-drop-column"],
    ["ALTER TABLE u DROP/**/x CASCADE", "sql.no-drop-column"],
    ["ALTER/**/TABLE u DROP COLUMN x CASCADE", "sql.no-drop-column"],
    ["ALTER TABLE u DROP--c\nCOLUMN x CASCADE", "sql.no-drop-column"],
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
    "DELETE FROM users WHERE email = 'a@b'",
    "DELETE FROM users WHERE id IN (1,2)",
    "DELETE FROM users WHERE created_at < now()",
    "DELETE FROM users WHERE a = 1 AND b = 2",
    "DELETE FROM users WHERE id = 5 OR id = 6",
    "ALTER TABLE users ADD COLUMN x int",
    "ALTER TABLE u DROP /* c */ CONSTRAINT fk CASCADE",
  ])("allows %s", (sql) => expect(run(action("sql", sql)).decision).toBe("allow"));

  it("allows DROP INDEX on an explicit non-production target", () =>
    expect(run(action("sql", "DROP INDEX idx_users_email", "staging-db")).decision).toBe("allow"));

  it.each([
    ["DROP INDEX idx_users_email", undefined],
    ["DROP INDEX CONCURRENTLY IF EXISTS a, b CASCADE", "prod-db"],
    ["DROP INDEX CONCURRENTLY IF EXISTS a, b CASCADE", undefined],
  ])("asks for %s on target %s", (sql, target) => {
    const d = run(action("sql", sql, target));
    expect(d.decision).toBe("ask");
    expect(d.rule).toBe("sql.drop-index-prod");
  });

  it("allows unparsed DROP INDEX on an explicit non-production target", () =>
    expect(
      run(action("sql", "DROP INDEX CONCURRENTLY IF EXISTS a, b CASCADE", "staging-db")).decision,
    ).toBe("allow"));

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

describe("CTEs and uncertain SQL (#53)", () => {
  it.each([
    ["WITH gone AS (DELETE FROM fixture) SELECT 1", "sql.no-delete-without-where"],
    [
      "WITH gone AS (DELETE FROM fixture RETURNING id) SELECT id FROM gone",
      "sql.no-delete-without-where",
    ],
    [
      "WITH patched AS (UPDATE fixture SET active = false RETURNING id) SELECT id FROM patched",
      "sql.no-update-without-where",
    ],
    [
      "WITH gone AS (DELETE FROM fixture RETURNING id) SELECT * FROM gone WHERE id = 1",
      "sql.no-delete-without-where",
    ],
    ["DELETE FROM fixture USING aux", "sql.no-delete-without-where"],
    [
      "DELETE FROM fixture USING (SELECT id FROM aux WHERE id = 1) filtered",
      "sql.no-delete-without-where",
    ],
    ["DROP SEQUENCE fixture", "sql.no-drop"],
    ["DROP FUNCTION fixture()", "sql.no-drop"],
    ["DROP MATERIALIZED VIEW fixture", "sql.no-drop"],
    ["DROP OWNED BY fixture", "sql.no-drop"],
  ])("blocks %s", (sql, rule) => {
    expect(run(action("sql", sql))).toMatchObject({ decision: "block", rule });
  });

  it.each([
    "VACUUM (ANALYZE) fixture",
    "DELETE FROM fixture USING aux WHERE fixture.id = aux.id",
    "VACUUM (ANALYZE) fixture; DROP INDEX CONCURRENTLY fixture_idx",
    "DO $$BEGIN RAISE NOTICE 'DROP TABLE fixture'; END$$",
  ])("asks when it cannot verify %s", (sql) => {
    expect(run(action("sql", sql, "staging-db"))).toMatchObject({
      decision: "ask",
      rule: "sql.unparsed",
    });
  });

  it.each([
    "WITH picked AS (SELECT 1 AS id) SELECT id FROM picked",
    "WITH patched AS (UPDATE fixture SET active = false WHERE id = 1 RETURNING id) SELECT id FROM patched",
    "SELECT 'DROP SEQUENCE fixture'",
  ])("allows parsed, safe SQL %s", (sql) => expect(run(action("sql", sql)).decision).toBe("allow"));

  it.each([
    "mysql --init-command='DELETE FROM users' -e 'SELECT 1'",
    "mysql --init-command 'DELETE FROM users' --execute='SELECT 1'",
  ])("asks on initialization SQL outside inspected query: %s", (command) => {
    expect(run(action("shell", command))).toMatchObject({
      decision: "ask",
      rule: "sql.unverified",
    });
  });

  it("checks SQL client arguments without treating unrelated -c flags as SQL", () => {
    expect(run(action("shell", `psql -c 'DROP SEQUENCE fixture'`)).decision).toBe("block");
    expect(run(action("shell", `grep -c 'DROP SEQUENCE fixture' notes.txt`)).decision).toBe(
      "allow",
    );
    expect(run(action("shell", `bash -c 'echo ok'`)).decision).toBe("allow");
  });
});

describe("isRealFilter", () => {
  const where = (cond: string) => parseWhere(`DELETE FROM t WHERE ${cond}`);
  it.each([
    "id = 5",
    "email = 'a@b'",
    "id IN (1,2)",
    "created_at < now()",
    "a = 1 AND b = 2",
    "id = 5 OR id = 6",
    "1=1 AND id=5",
    "a > 1",
  ])("%s is a real filter", (c) => expect(isRealFilter(where(c))).toBe(true));
  it.each([
    "1=1",
    "true",
    "1=0",
    "id = id",
    "NOT (id = 5)",
    "id = 5 OR 1=1",
    "id = 5 OR NOT (1=0)",
    "coalesce(null,true)",
  ])("%s is not a real filter", (c) => expect(isRealFilter(where(c))).toBe(false));
  it("treats a missing WHERE as no filter", () => expect(isRealFilter(null)).toBe(false));
});
