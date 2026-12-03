import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import type { LoopCounter } from "../engine/budget.js";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_STATE_BYTES = 1024 * 1024;
const LOCK_TIMEOUT_MS = 200;
const DIGEST = /^[0-9a-f]{64}$/;
const WAIT = new Int32Array(new SharedArrayBuffer(4));

type Session = { updatedAt: number; counts: Record<string, number> };
type State = { version: 1; sessions: Record<string, Session> };

const errorCode = (e: unknown): string | undefined => (e as NodeJS.ErrnoException).code;
const digest = (parts: readonly unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

function readState(path: string): State {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (e) {
    if (errorCode(e) === "ENOENT") return { version: 1, sessions: {} };
    throw e;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_STATE_BYTES) throw new Error("Invalid loop state file");
    const raw: unknown = JSON.parse(readFileSync(fd, "utf8"));
    if (!record(raw) || raw.version !== 1 || !record(raw.sessions)) {
      throw new Error("Invalid loop state");
    }
    const sessions: Record<string, Session> = {};
    for (const [key, session] of Object.entries(raw.sessions)) {
      if (
        !DIGEST.test(key) ||
        !record(session) ||
        typeof session.updatedAt !== "number" ||
        !Number.isSafeInteger(session.updatedAt) ||
        session.updatedAt < 0 ||
        !record(session.counts)
      )
        throw new Error("Invalid loop session");
      const counts: Record<string, number> = {};
      for (const [action, count] of Object.entries(session.counts)) {
        if (
          !DIGEST.test(action) ||
          typeof count !== "number" ||
          !Number.isSafeInteger(count) ||
          count < 1
        )
          throw new Error("Invalid loop counter");
        counts[action] = count;
      }
      sessions[key] = { updatedAt: session.updatedAt, counts };
    }
    return { version: 1, sessions };
  } finally {
    closeSync(fd);
  }
}

/** Serialize updates across hook processes; contention is bounded, not an untracked allow. */
function acquireLock(path: string): number {
  const deadline = performance.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      return openSync(path, "wx", 0o600);
    } catch (e) {
      if (errorCode(e) !== "EEXIST" || performance.now() >= deadline) throw e;
      Atomics.wait(WAIT, 0, 0, 10);
    }
  }
}

/** CLI only. The browser and library engine use an injectable in-memory store. */
export function persistentLoopCounter(cwd = process.cwd(), now = Date.now): LoopCounter {
  return (a) => {
    const dir = join(cwd, ".agentgate");
    try {
      mkdirSync(dir, { mode: 0o700 });
    } catch (e) {
      if (errorCode(e) !== "EEXIST") throw e;
    }
    if (!lstatSync(dir).isDirectory()) throw new Error("Invalid loop state directory");
    const path = join(dir, "state.json");
    const lockPath = join(dir, "state.lock");
    const lock = acquireLock(lockPath);
    try {
      const time = now();
      const state = readState(path);
      for (const [key, session] of Object.entries(state.sessions)) {
        if (time - session.updatedAt >= SESSION_TTL_MS) delete state.sessions[key];
      }
      const sessionKey = digest([a.sessionId]);
      const session = (state.sessions[sessionKey] ??= { updatedAt: time, counts: {} });
      const actionKey = digest([a.tool, a.target ?? null, a.input]);
      const count = Math.min((session.counts[actionKey] ?? 0) + 1, Number.MAX_SAFE_INTEGER);
      session.counts[actionKey] = count;
      session.updatedAt = time;
      const body = JSON.stringify(state);
      if (Buffer.byteLength(body) > MAX_STATE_BYTES) throw new Error("Loop state limit exceeded");
      const temp = join(dir, `.state-${randomUUID()}.tmp`);
      const fd = openSync(temp, "wx", 0o600);
      try {
        try {
          writeFileSync(fd, body);
        } finally {
          closeSync(fd);
        }
        renameSync(temp, path);
      } catch (e) {
        try {
          unlinkSync(temp);
        } catch {
          // Preserve the original storage failure if cleanup also fails.
        }
        throw e;
      }
      return count;
    } finally {
      closeSync(lock);
      unlinkSync(lockPath);
    }
  };
}
