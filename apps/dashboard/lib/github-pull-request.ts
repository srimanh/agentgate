import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_BODY_BYTES = 256 * 1024;
const DEADLINE_MS = 5_000;
const DEDUPE_TTL_MS = 15 * 60 * 1_000;
const MAX_DELIVERIES = 1_024;
const SLACK_API = "https://slack.com/api/";

// Best-effort, per-process only: suppress concurrent and recently successful byte-identical
// deliveries. Restarts, other instances, TTL expiry and ambiguous Slack timeouts can duplicate.
// GitHub's delivery ID header is unsigned; use the verified body signature as the key instead.
const deliveries = new Map<string, number>();

class BodyTooLarge extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function status(code: number): Response {
  return new Response(null, { status: code, headers: { "Cache-Control": "no-store" } });
}

async function readBody(message: Request | Response, signal: AbortSignal): Promise<Buffer> {
  const length = message.headers.get("content-length");
  if (length !== null && Number(length) > MAX_BODY_BYTES) {
    void message.body?.cancel().catch(() => {});
    throw new BodyTooLarge();
  }
  if (!message.body) return Buffer.alloc(0);

  const reader = message.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  const bytes = Buffer.allocUnsafe(MAX_BODY_BYTES);
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return bytes.subarray(0, total);
      if (total + value.byteLength > MAX_BODY_BYTES) {
        cancel();
        throw new BodyTooLarge();
      }
      bytes.set(value, total);
      total += value.byteLength;
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

// Bound the handler even if a stream's cancellation or a transport does not settle promptly.
async function withinDeadline<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let abort!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([interrupted, run()]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

function parseJson(bytes: Buffer): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

async function notifySlack(
  channel: string,
  token: string,
  action: "opened" | "reopened",
  number: number,
  signal: AbortSignal,
): Promise<boolean> {
  const options = {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    redirect: "error",
    signal,
  } as const;

  // Private channel IDs can start with C or G. Verify visibility and bot membership.
  // The staging bot needs groups:read for this check and chat:write for posting.
  const info = await fetch(`${SLACK_API}conversations.info?channel=${channel}`, options);
  if (!info.ok) {
    void info.body?.cancel().catch(() => {});
    return false;
  }
  const result = parseJson(await readBody(info, signal));
  if (
    !isRecord(result) ||
    result.ok !== true ||
    !isRecord(result.channel) ||
    result.channel.id !== channel ||
    result.channel.is_private !== true ||
    result.channel.is_member !== true ||
    (result.channel.is_channel !== true && result.channel.is_group !== true) ||
    result.channel.is_shared !== false ||
    result.channel.is_ext_shared !== false ||
    result.channel.is_org_shared === true ||
    result.channel.is_pending_ext_shared === true ||
    result.channel.is_archived === true
  ) {
    return false;
  }

  signal.throwIfAborted();
  const posted = await fetch(`${SLACK_API}chat.postMessage`, {
    ...options,
    method: "POST",
    headers: { ...options.headers, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      channel,
      text: `AgentGate pilot: pull request #${number} ${action}.`,
      mrkdwn: false,
      unfurl_links: false,
      unfurl_media: false,
    }),
  });
  if (!posted.ok) {
    void posted.body?.cancel().catch(() => {});
    return false;
  }
  const receipt = parseJson(await readBody(posted, signal));
  return isRecord(receipt) && receipt.ok === true;
}

export async function handleGitHubPullRequest(req: Request): Promise<Response> {
  if (process.env.GITHUB_PR_PILOT_ENABLED !== "true") return status(404);

  // Use a dedicated secret for this webhook on the staging pilot only.
  const secret = process.env.GITHUB_PR_WEBHOOK_SECRET;
  const repoId = process.env.GITHUB_PR_REPOSITORY_ID;
  const channel = process.env.GITHUB_PR_SLACK_CHANNEL_ID;
  const token = process.env.SLACK_BOT_TOKEN;
  if (
    !secret ||
    !repoId ||
    !/^[1-9][0-9]*$/.test(repoId) ||
    !isPositiveInt(Number(repoId)) ||
    !channel ||
    !/^[CG][A-Z0-9]{1,31}$/.test(channel) ||
    !token
  ) {
    return status(503);
  }

  const signature = req.headers.get("x-hub-signature-256");
  if (!signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return status(401);

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), DEADLINE_MS);
  const signal = AbortSignal.any([timeout.signal, req.signal]);
  try {
    let raw: Buffer;
    try {
      raw = await withinDeadline(signal, () => readBody(req, signal));
    } catch (err) {
      if (signal.aborted) return status(504);
      return status(err instanceof BodyTooLarge ? 413 : 400);
    }

    const digest = createHmac("sha256", secret).update(raw).digest();
    if (!timingSafeEqual(Buffer.from(signature.slice(7), "hex"), digest)) return status(401);
    if (req.headers.get("x-github-event") !== "pull_request") return status(204);

    let payload: unknown;
    try {
      payload = parseJson(raw);
    } catch {
      return status(400);
    }
    if (!isRecord(payload) || typeof payload.action !== "string") return status(400);
    const { action, repository, number, pull_request: pullRequest } = payload;
    if (action !== "opened" && action !== "reopened") return status(204);
    if (!isRecord(repository) || !isPositiveInt(repository.id)) return status(400);
    if (String(repository.id) !== repoId) return status(204);
    if (!isPositiveInt(number) || !isRecord(pullRequest) || pullRequest.number !== number) {
      return status(400);
    }

    const now = Date.now();
    for (const [key, expires] of deliveries) {
      if (expires <= now) deliveries.delete(key);
    }
    const key = digest.toString("hex");
    const existing = deliveries.get(key);
    if (existing !== undefined) return status(existing === Infinity ? 503 : 204);
    if (deliveries.size >= MAX_DELIVERIES) return status(503);

    let posted = false;
    deliveries.set(key, Infinity);
    try {
      posted = await withinDeadline(signal, () =>
        notifySlack(channel, token, action, number, signal),
      );
      return status(posted ? 204 : 502);
    } catch {
      return status(signal.aborted ? 504 : 502);
    } finally {
      if (posted) deliveries.set(key, Date.now() + DEDUPE_TTL_MS);
      else deliveries.delete(key);
    }
  } finally {
    clearTimeout(timer);
  }
}
