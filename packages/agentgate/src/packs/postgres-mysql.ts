/**
 * `postgres-mysql` pack: destructive SQL run through the database CLIs.
 * Written from the PostgreSQL and MySQL reference manuals.
 */
import { cmd, type Parsed } from "./match.js";
import type { Pack } from "./types.js";

const inlineArgs = (words: string[]): string =>
  words
    .map((w, i) =>
      ["-c", "-e", "--command", "--execute"].includes(words[i - 1] ?? "")
        ? w
        : /^--(command|execute)=/.test(w)
          ? w.slice(w.indexOf("=") + 1)
          : "",
    )
    .join(" ");

/**
 * SQL the CLI would run: inline (`psql -c`, `mysql -e`, `--command=`,
 * `--execute=`) plus piped stdin (`echo 'DROP ...' | psql`).
 */
const inlineSql = (p: Parsed): string => [inlineArgs(p.words), p.stdin].join(" ");

const sqlCli = (re: RegExp) => cmd(["psql", "mysql", "mariadb"], (p) => re.test(inlineSql(p)));

export const postgresMysqlPack: Pack = {
  id: "postgres-mysql",
  description: "dropdb, DROP/TRUNCATE via psql or mysql, and admin drops",
  rules: [
    {
      id: "dropdb",
      tool: "shell",
      match: cmd(["dropdb", "dropuser"], () => true),
      decision: "block",
      risk: "high",
      reason: "Drops a PostgreSQL database or role permanently",
      saferAlternative: "Take a pg_dump first and ask a human to drop it",
      references: ["https://www.postgresql.org/docs/current/app-dropdb.html"],
      examples: {
        block: ["dropdb production", "dropdb -h db.internal app"],
        allow: ["createdb scratch", "pg_dump production > backup.sql"],
      },
    },
    {
      id: "cli-drop",
      tool: "shell",
      match: sqlCli(/\bdrop\s+(database|schema|table)\b/i),
      decision: "block",
      risk: "high",
      reason: "Inline SQL drops a database, schema or table",
      references: [
        "https://www.postgresql.org/docs/current/sql-dropdatabase.html",
        "https://dev.mysql.com/doc/refman/8.0/en/drop-database.html",
      ],
      examples: {
        block: [
          `psql -c "DROP DATABASE prod"`,
          `mysql -u root -e "drop table users"`,
          `echo 'DROP DATABASE prod' | psql`,
        ],
        allow: [`psql -c "SELECT 1"`, `mysql -e "SHOW TABLES"`],
      },
    },
    {
      id: "cli-truncate",
      tool: "shell",
      match: sqlCli(/\btruncate\b/i),
      decision: "block",
      risk: "high",
      reason: "Inline SQL truncates a table",
      references: ["https://www.postgresql.org/docs/current/sql-truncate.html"],
      examples: {
        block: [`psql -c "TRUNCATE orders"`, `mysql --execute="TRUNCATE TABLE logs"`],
        allow: [`psql -c "SELECT count(*) FROM orders"`, `mysql -e "DESCRIBE logs"`],
      },
    },
    {
      id: "cli-delete-no-where",
      tool: "shell",
      match: cmd(["psql", "mysql", "mariadb"], (p) => {
        const s = inlineSql(p);
        return /\bdelete\s+from\b/i.test(s) && !/\bwhere\b/i.test(s);
      }),
      decision: "block",
      risk: "high",
      reason: "DELETE without WHERE empties the table",
      references: ["https://www.postgresql.org/docs/current/sql-delete.html"],
      examples: {
        block: [`psql -c "DELETE FROM users"`, `mysql -e "delete from sessions;"`],
        allow: [`psql -c "DELETE FROM users WHERE id = 1"`, `psql -c "SELECT * FROM users"`],
      },
    },
    {
      id: "mysqladmin-drop",
      tool: "shell",
      match: cmd(["mysqladmin"], (p) => p.words.some((w) => w.toLowerCase() === "drop")),
      decision: "block",
      risk: "high",
      reason: "mysqladmin drop deletes a database",
      references: ["https://dev.mysql.com/doc/refman/8.0/en/mysqladmin.html"],
      examples: {
        block: ["mysqladmin drop shop", "mysqladmin -u root -f drop shop"],
        allow: ["mysqladmin status", "mysqladmin create shop"],
      },
    },
  ],
};
