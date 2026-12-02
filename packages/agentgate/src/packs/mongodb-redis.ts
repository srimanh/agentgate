/**
 * `mongodb-redis` pack: data-wiping commands in the MongoDB and Redis CLIs.
 * Written from the MongoDB manual and redis.io command docs.
 */
import { cmd, type Parsed } from "./match.js";
import type { Pack } from "./types.js";

/**
 * JavaScript mongosh would run: `--eval`/`-e` scripts plus piped stdin.
 * Bracket access is folded to dot form (`db["dropDatabase"]()` ->
 * `db.dropDatabase()`) so one regex covers both spellings.
 */
export const mongoScript = (p: Parsed): string =>
  [
    ...p.words.map((w, i) =>
      ["--eval", "-e"].includes(p.words[i - 1] ?? "")
        ? w
        : w.startsWith("--eval=")
          ? w.slice(7)
          : "",
    ),
    p.stdin,
  ]
    .join(" ")
    .replace(/\[\s*["'`](\w+)["'`]\s*\]/g, ".$1");

const mongo = (re: RegExp) => cmd(["mongosh", "mongo"], (p) => re.test(mongoScript(p)));

/**
 * Redis command words redis-cli would send: the first non-option argument
 * (later words are keys/values, so `GET flushall` is safe), plus the first word
 * of every piped stdin line.
 */
const redisCommands = (p: Parsed): string[] => [
  (p.sub ?? "").toUpperCase(),
  ...p.stdin.split(/[\n;]/).map((l) => (l.trim().split(/\s+/)[0] ?? "").toUpperCase()),
];
const redis = (...names: string[]) =>
  cmd(["redis-cli"], (p) => redisCommands(p).some((w) => names.includes(w)));

export const mongodbRedisPack: Pack = {
  id: "mongodb-redis",
  description: "dropDatabase, collection drops, FLUSHALL and friends",
  rules: [
    {
      id: "mongo-drop-database",
      tool: "shell",
      match: mongo(/\.dropDatabase\s*\(|\bdropDatabase\s*:/),
      decision: "block",
      risk: "high",
      reason: "dropDatabase() deletes the whole database",
      references: ["https://www.mongodb.com/docs/manual/reference/method/db.dropDatabase/"],
      examples: {
        block: [
          `mongosh prod --eval "db.dropDatabase()"`,
          `mongo --eval="db.getSiblingDB('x').dropDatabase()"`,
          `mongosh -e 'db["dropDatabase"]()'`,
          `mongosh --eval 'db.runCommand({dropDatabase: 1})'`,
          `echo 'db.dropDatabase()' | mongosh`,
        ],
        allow: [`mongosh --eval "db.stats()"`, `mongosh --eval "show dbs"`],
      },
    },
    {
      id: "mongo-drop-or-wipe-collection",
      tool: "shell",
      match: mongo(
        /\.drop\s*\(|\bdrop\s*:\s*["'`]|\.deleteMany\s*\(\s*\{\s*\}\s*\)|\.remove\s*\(\s*\{\s*\}\s*\)/,
      ),
      decision: "block",
      risk: "high",
      reason: "Drops a collection or deletes every document in it",
      references: [
        "https://www.mongodb.com/docs/manual/reference/method/db.collection.drop/",
        "https://www.mongodb.com/docs/manual/reference/method/db.collection.deleteMany/",
      ],
      examples: {
        block: [`mongosh --eval "db.users.drop()"`, `mongosh --eval "db.users.deleteMany({})"`],
        allow: [
          `mongosh --eval "db.users.deleteMany({_id: 1})"`,
          `mongosh --eval "db.users.find()"`,
        ],
      },
    },
    {
      id: "redis-flush",
      tool: "shell",
      match: redis("FLUSHALL", "FLUSHDB"),
      decision: "block",
      risk: "high",
      reason: "FLUSHALL/FLUSHDB deletes every key",
      references: ["https://redis.io/docs/latest/commands/flushall/"],
      examples: {
        block: [
          "redis-cli FLUSHALL",
          "redis-cli -h cache -n 2 flushdb",
          "echo FLUSHALL | redis-cli",
        ],
        allow: ["redis-cli GET key", "redis-cli DBSIZE", "redis-cli GET flushall"],
      },
    },
    {
      id: "redis-shutdown-config",
      tool: "shell",
      match: redis("SHUTDOWN", "DEBUG"),
      decision: "ask",
      risk: "medium",
      reason: "Stops or crashes the Redis server",
      references: ["https://redis.io/docs/latest/commands/shutdown/"],
      examples: {
        block: ["redis-cli SHUTDOWN", "redis-cli -p 6380 debug segfault"],
        allow: ["redis-cli INFO", "redis-cli PING"],
      },
    },
    {
      id: "redis-bulk-delete",
      tool: "shell",
      match: cmd(
        ["redis-cli"],
        (p) => p.flags.includes("--scan") && p.words.some((w) => /^(del|unlink)$/i.test(w)),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Pattern scan piped to DEL removes many keys at once",
      references: ["https://redis.io/docs/latest/commands/del/"],
      examples: {
        block: ["redis-cli --scan --pattern 'user:*' del", "redis-cli --scan --pattern x unlink"],
        allow: ["redis-cli --scan --pattern 'user:*'", "redis-cli DEL one-key"],
      },
    },
  ],
};
