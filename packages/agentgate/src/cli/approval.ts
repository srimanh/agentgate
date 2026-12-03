/**
 * CLI-ASK: authenticated client for creating and polling human approvals.
 *
 * Approval requests are security-critical and never use best-effort telemetry
 * semantics: POST is never retried automatically, deadlines clamp monotonic
 * elapsed time against server `expiresAt`, and only an in-budget `"approved"`
 * decision authorizes `"allow"`.
 */
import { performance } from "node:perf_hooks";
import type { Action, Decision } from "../types.js";
import { redactProviderCredentials } from "../engine/secrets.js";

export const POLL_INTERVAL_MS = 1000;
export const APPROVAL_REQUEST_TIMEOUT_MS = 5000;
export const DEFAULT_APPROVAL_TIMEOUT_SECONDS = 120;

const MAX_INPUT = 4000;
const MAX_BODY_BYTES = 16 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = new Set(["pending", "approved", "denied", "expired"]);

export interface ApprovalApiConfig {
  baseUrl: string;
  projectKey: string;
}

export type ApprovalConfigResult =
  | { configured: false }
  | { configured: true; valid: true; config: ApprovalApiConfig }
  | { configured: true; valid: false; reason: string };

export interface ResolveApprovalOptions {
  policyTimeoutSeconds?: number;
  pollIntervalMs?: number;
  requestTimeoutMs?: number;
  fetchFn?: typeof fetch;
  now?: () => number;
  wallNow?: () => number;
  sleep?: (ms: number) => Promise<void>;
  stderr?: (line: string) => void;
}

interface PostApprovalResponse {
  id: string;
  eventId: string;
  status: "pending";
  expiresAt: string;
}

interface GetApprovalResponse {
  id: string;
  status: "pending" | "approved" | "denied" | "expired";
  decidedBy: string | null;
  decidedAt: string | null;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

const sanitizeText = (s: string, maxLen = 120): string =>
  Array.from(s)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 0x20 || code === 0x7f ? " " : ch;
    })
    .join("")
    .slice(0, maxLen);

export const hasApprovalApiUrl = (): boolean =>
  Boolean((process.env.AGENTGATE_API_URL ?? "").trim());

/**
 * Validate AGENTGATE_API_URL and AGENTGATE_PROJECT_KEY without touching any
 * Supabase credentials. Production deployments should use HTTPS.
 */
export function validateApiConfig(): ApprovalConfigResult {
  const rawUrl = (process.env.AGENTGATE_API_URL ?? "").trim();
  if (!rawUrl) return { configured: false };

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { configured: true, valid: false, reason: "invalid AGENTGATE_API_URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      configured: true,
      valid: false,
      reason: "AGENTGATE_API_URL must use http or https",
    };
  }
  if (parsed.username || parsed.password) {
    return {
      configured: true,
      valid: false,
      reason: "AGENTGATE_API_URL must not contain embedded credentials",
    };
  }
  const projectKey = (process.env.AGENTGATE_PROJECT_KEY ?? "").trim();
  if (!projectKey) {
    return { configured: true, valid: false, reason: "missing AGENTGATE_PROJECT_KEY" };
  }

  const basePath = parsed.pathname.replace(/\/+$/, "");
  return {
    configured: true,
    valid: true,
    config: {
      baseUrl: `${parsed.origin}${basePath}`,
      projectKey,
    },
  };
}

/** Trim `input` by code points so serialized JSON remains under the 16KB server limit. */
function buildApprovalPayload(action: Action, decision: Decision): string | null {
  let chars = Array.from(redactProviderCredentials(action.input)).slice(0, MAX_INPUT);
  for (;;) {
    const body = JSON.stringify({
      sessionId: action.sessionId,
      user: action.user,
      tool: action.tool,
      input: chars.join(""),
      ...(action.target !== undefined ? { target: action.target } : {}),
      decision: decision.decision,
      rule: decision.rule,
      reason: decision.reason,
      risk: decision.risk,
    });
    if (Buffer.byteLength(body, "utf8") <= MAX_BODY_BYTES) return body;
    if (chars.length === 0) return null;
    chars = chars.slice(0, Math.floor(chars.length / 2));
  }
}

function parsePostResponse(rawText: string): PostApprovalResponse | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  if (typeof parsed.id !== "string" || !UUID_RE.test(parsed.id)) return null;
  if (typeof parsed.eventId !== "string" || !UUID_RE.test(parsed.eventId)) return null;
  if (parsed.status !== "pending") return null;
  if (typeof parsed.expiresAt !== "string" || !Number.isFinite(Date.parse(parsed.expiresAt))) {
    return null;
  }
  return {
    id: parsed.id,
    eventId: parsed.eventId,
    status: "pending",
    expiresAt: parsed.expiresAt,
  };
}

function parseGetResponse(rawText: string, expectedId: string): GetApprovalResponse | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  if (
    typeof parsed.id !== "string" ||
    !UUID_RE.test(parsed.id) ||
    parsed.id.toLowerCase() !== expectedId.toLowerCase()
  ) {
    return null;
  }
  if (typeof parsed.status !== "string" || !VALID_STATUSES.has(parsed.status)) return null;

  const decidedBy = parsed.decidedBy;
  if (decidedBy !== null && typeof decidedBy !== "string") return null;
  const decidedAt = parsed.decidedAt;
  if (
    decidedAt !== null &&
    (typeof decidedAt !== "string" || !Number.isFinite(Date.parse(decidedAt)))
  ) {
    return null;
  }
  // Pending approvals cannot carry reviewer decision metadata.
  if (parsed.status === "pending" && (decidedBy !== null || decidedAt !== null)) {
    return null;
  }

  return {
    id: parsed.id,
    status: parsed.status as GetApprovalResponse["status"],
    decidedBy,
    decidedAt,
  };
}

async function fetchBoundedText(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("request timeout")), timeoutMs);
  try {
    const res = await fetchFn(url, {
      ...init,
      redirect: "manual",
      signal: controller.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`unexpected HTTP redirect (${res.status})`);
    }
    const text = await res.text();
    return { status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const defaultStderr = (line: string) => {
  process.stderr.write(`${line}\n`);
};

const expiredDecision = (decision: Decision, reason: string): Decision => ({
  decision: "block",
  rule: "approval.expired",
  reason,
  risk: decision.risk,
});

/**
 * Create one approval via POST /api/approvals and poll GET /api/approvals/:id
 * sequentially until decided or expired. Never retries POST automatically.
 */
export async function resolveApproval(
  action: Action,
  decision: Decision,
  options: ResolveApprovalOptions = {},
): Promise<Decision> {
  if (decision.decision !== "ask") return decision;

  const logErr = options.stderr ?? defaultStderr;
  const now = options.now ?? (() => performance.now());
  const wallNow = options.wallNow ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const fetchFn = options.fetchFn ?? fetch;
  const pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;
  const requestTimeoutMs = options.requestTimeoutMs ?? APPROVAL_REQUEST_TIMEOUT_MS;

  const policyTimeoutSeconds = options.policyTimeoutSeconds ?? DEFAULT_APPROVAL_TIMEOUT_SECONDS;
  if (!Number.isFinite(policyTimeoutSeconds) || policyTimeoutSeconds <= 0) {
    logErr("[agentgate] invalid approval.timeout_seconds; asking locally");
    return decision;
  }

  const cfg = validateApiConfig();
  if (!cfg.configured) return decision;
  if (!cfg.valid) {
    logErr(`[agentgate] ${cfg.reason}; asking locally`);
    return decision;
  }

  const payload = buildApprovalPayload(action, decision);
  if (!payload) {
    logErr("[agentgate] approval payload exceeds server size limit; asking locally");
    return decision;
  }

  const startTime = now();
  const localDeadline = startTime + policyTimeoutSeconds * 1000;

  let created: PostApprovalResponse | null = null;
  let createdStatus = 0;

  const postRemaining = localDeadline - now();
  if (postRemaining <= 0) {
    return expiredDecision(decision, "Approval timed out before creation");
  }

  try {
    const res = await fetchBoundedText(
      fetchFn,
      `${cfg.config.baseUrl}/api/approvals`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-agentgate-key": cfg.config.projectKey,
        },
        body: payload,
      },
      Math.min(requestTimeoutMs, postRemaining),
    );
    createdStatus = res.status;

    if (now() >= localDeadline) {
      return expiredDecision(decision, "Approval timed out while creating request");
    }

    if (res.status === 201 || res.status === 502) {
      created = parsePostResponse(res.text);
      if (!created) {
        logErr(`[agentgate] invalid approval API response (HTTP ${res.status}); asking locally`);
        return decision;
      }
      if (res.status === 502) {
        logErr(
          `[agentgate] Slack notification failed (HTTP 502); polling retained approval ${created.id}`,
        );
      }
    } else {
      logErr(`[agentgate] approval creation failed (HTTP ${createdStatus}); asking locally`);
      return decision;
    }
  } catch (e) {
    if (now() >= localDeadline) {
      return expiredDecision(decision, "Approval timed out while waiting for server");
    }
    const detail = e instanceof Error ? sanitizeText(e.message) : "network error";
    logErr(`[agentgate] approval creation unavailable (${detail}); asking locally`);
    return decision;
  }

  const serverExpWall = Date.parse(created.expiresAt);
  const serverRemaining = serverExpWall - wallNow();
  if (serverRemaining <= 0) {
    return expiredDecision(decision, "Approval request expired");
  }

  // Lock the monotonic deadline to whichever arrives earlier (never extended if wall clock drifts back).
  const effectiveDeadline = Math.min(localDeadline, now() + serverRemaining);
  const isExpiredNow = () => now() >= effectiveDeadline || wallNow() >= serverExpWall;

  while (!isExpiredNow()) {
    const remainingBeforeSleep = Math.min(effectiveDeadline - now(), serverExpWall - wallNow());
    if (remainingBeforeSleep <= 0) {
      return expiredDecision(decision, "Approval timed out waiting for human decision");
    }

    await sleep(Math.min(pollIntervalMs, remainingBeforeSleep));
    if (isExpiredNow()) {
      return expiredDecision(decision, "Approval timed out waiting for human decision");
    }

    const remainingBeforeGet = Math.min(effectiveDeadline - now(), serverExpWall - wallNow());
    if (remainingBeforeGet <= 0) {
      return expiredDecision(decision, "Approval timed out waiting for human decision");
    }

    let pollStatus = 0;
    let pollText = "";
    try {
      const res = await fetchBoundedText(
        fetchFn,
        `${cfg.config.baseUrl}/api/approvals/${created.id}`,
        {
          method: "GET",
          headers: {
            "x-agentgate-key": cfg.config.projectKey,
            "cache-control": "no-store",
          },
        },
        Math.min(requestTimeoutMs, remainingBeforeGet),
      );
      pollStatus = res.status;
      pollText = res.text;
    } catch (e) {
      if (isExpiredNow()) {
        return expiredDecision(decision, "Approval timed out while polling");
      }
      const detail = e instanceof Error ? sanitizeText(e.message) : "network error";
      logErr(`[agentgate] approval polling failed (${detail}); asking locally`);
      return decision;
    }

    // Check deadline immediately after consuming body so late approvals are rejected.
    if (isExpiredNow()) {
      return expiredDecision(decision, "Approval timed out before response was accepted");
    }

    if (pollStatus !== 200) {
      logErr(`[agentgate] approval polling failed (HTTP ${pollStatus}); asking locally`);
      return decision;
    }

    const polled = parseGetResponse(pollText, created.id);
    if (!polled) {
      logErr("[agentgate] invalid approval status payload; asking locally");
      return decision;
    }

    if (polled.status === "approved") {
      const by = polled.decidedBy ? sanitizeText(polled.decidedBy, 60) : null;
      return {
        decision: "allow",
        rule: "approval.approved",
        reason: by ? `Approved by ${by}` : "Approved by human reviewer",
        risk: decision.risk,
      };
    }
    if (polled.status === "denied") {
      const by = polled.decidedBy ? sanitizeText(polled.decidedBy, 60) : null;
      return {
        decision: "block",
        rule: "approval.denied",
        reason: by ? `Denied by ${by}` : "Denied by human reviewer",
        risk: decision.risk,
      };
    }
    if (polled.status === "expired") {
      return expiredDecision(decision, "Approval request expired");
    }
  }

  return expiredDecision(decision, "Approval timed out waiting for human decision");
}
