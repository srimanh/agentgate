import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  futimesSync,
  opendirSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { hasInjectionSignal, MAX_SCAN_CHARS } from "../engine/injection.js";

const TTL_MS = 60 * 60 * 1000;
const MAX_HOOK_BYTES = 1024 * 1024;
export const MAX_SESSION_MARKERS = 256;
const MARKER_NAME = /^[a-f0-9]{64}$/;
const OVERFLOW = "overflow";
const BUSY = ".update-lock";
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";
const signalDir = (cwd: string) => join(cwd, ".agentgate", "injection");
const signalPath = (cwd: string, session: string) =>
  join(signalDir(cwd), createHash("sha256").update(session).digest("hex"));

function verifiedDir(path: string, create: boolean): boolean {
  try {
    if (create) {
      try {
        mkdirSync(path, { mode: 0o700 });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
    }
    if (!lstatSync(path).isDirectory()) throw new Error("Invalid AgentGate state directory");
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw e;
  }
}

function touchMarker(path: string): void {
  const fd = openSync(
    path,
    constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    0o600,
  );
  try {
    if (!fstatSync(fd).isFile()) throw new Error("Invalid AgentGate session marker");
    const now = new Date();
    futimesSync(fd, now, now);
  } finally {
    closeSync(fd);
  }
}

function markerActive(path: string, now: number): boolean {
  try {
    const marker = lstatSync(path);
    if (!marker.isFile()) throw new Error("Invalid AgentGate session marker");
    return now - marker.mtimeMs < TTL_MS;
  } catch (e) {
    if (missing(e)) return false;
    throw e;
  }
}

/** Store only digests and timestamps. At capacity, ask project-wide rather than evict active flags. */
export function markSession(session: string, cwd = process.cwd()): void {
  verifiedDir(join(cwd, ".agentgate"), true);
  const dir = signalDir(cwd);
  verifiedDir(dir, true);
  const overflow = join(dir, OVERFLOW);
  const lockPath = join(dir, BUSY);
  let lock: number;
  try {
    lock = openSync(lockPath, "wx", 0o600);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    // Another observer is updating, or was interrupted. Never discard a signal.
    touchMarker(overflow);
    return;
  }
  try {
    const now = Date.now();
    const path = signalPath(cwd, session);
    const listing = opendirSync(dir);
    let count = 0;
    let scanned = 0;
    try {
      for (let entry; (entry = listing.readSync());) {
        if (++scanned > MAX_SESSION_MARKERS * 2) {
          touchMarker(overflow);
          return;
        }
        if (!MARKER_NAME.test(entry.name) || !entry.isFile()) continue;
        const candidate = join(dir, entry.name);
        if (markerActive(candidate, now)) count++;
        else {
          try {
            unlinkSync(candidate);
          } catch (e) {
            if (!missing(e)) throw e;
          }
        }
      }
    } finally {
      listing.closeSync();
    }
    if (count >= MAX_SESSION_MARKERS && !markerActive(path, now)) touchMarker(overflow);
    else touchMarker(path);
  } finally {
    closeSync(lock);
    unlinkSync(lockPath);
  }
}

export function sessionFlagged(session: string, cwd = process.cwd(), now = Date.now()): boolean {
  if (!verifiedDir(join(cwd, ".agentgate"), false) || !verifiedDir(signalDir(cwd), false))
    return false;
  return (
    markerActive(join(signalDir(cwd), OVERFLOW), now) || markerActive(signalPath(cwd, session), now)
  );
}

export function observeToolResult(
  raw: string,
  flag: (session: string) => void = markSession,
): void {
  if (raw.length > MAX_HOOK_BYTES) return;
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return;
  }
  if (!payload || typeof payload !== "object") return;
  const { hook_event_name, tool_name, tool_response, session_id } = payload as Record<
    string,
    unknown
  >;
  if (
    hook_event_name !== "PostToolUse" ||
    typeof tool_name !== "string" ||
    typeof session_id !== "string" ||
    !session_id ||
    session_id.length > 256
  )
    return;
  if (tool_name !== "WebFetch" && !/^mcp__github__\w+$/i.test(tool_name)) return;
  if (tool_response === undefined || tool_response === null) return;
  // Visit string values without searching JSON syntax or untrusted object keys.
  const pending: unknown[] = [tool_response];
  let remaining = MAX_SCAN_CHARS;
  let nodes = 0;
  while (pending.length && remaining > 0 && nodes++ < 4096) {
    const next = pending.pop();
    if (typeof next === "string") {
      const text = next.slice(0, remaining);
      if (hasInjectionSignal(text)) {
        flag(session_id);
        return;
      }
      remaining -= text.length;
    } else if (next && typeof next === "object") {
      const children = Object.values(next).slice(0, 4096 - pending.length);
      pending.push(...children.reverse());
    }
  }
}

export async function runObserve(): Promise<void> {
  let bytes = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_HOOK_BYTES) return;
    chunks.push(buffer);
  }
  try {
    observeToolResult(Buffer.concat(chunks).toString("utf8"));
  } catch {
    console.error("AgentGate could not persist the prompt-injection warning.");
    process.exitCode = 1;
  }
}
